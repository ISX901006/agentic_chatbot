"""Tool registry with least-privilege permission levels.

`read` tools run automatically. `write` tools (publish_campaign) require a
human approval token, verified and consumed here, in Python, before the tool
executes. Agents never receive the token, so an LLM cannot publish alone.
Every call is recorded (tool, permission, input, summary, duration).
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal, Protocol

from langchain_core.tools import BaseTool

from app.domain.models import ToolCallRecord
from app.errors import PermissionDeniedError

Permission = Literal["read", "write"]


class TokenVerifier(Protocol):
    def consume_approval_token(self, run_id: str, token: str) -> bool: ...


@dataclass(frozen=True)
class RegisteredTool:
    tool: BaseTool
    permission: Permission
    summarise: Callable[[Any], str]


class ToolRegistry:
    def __init__(self, verifier: TokenVerifier) -> None:
        self._verifier = verifier
        self._tools: dict[str, RegisteredTool] = {}

    def register(
        self, tool: BaseTool, permission: Permission, summarise: Callable[[Any], str] = str
    ) -> None:
        self._tools[tool.name] = RegisteredTool(tool, permission, summarise)

    def read_only_tools(self) -> list[BaseTool]:
        """The only tools that may ever be bound to an LLM."""
        return [t.tool for t in self._tools.values() if t.permission == "read"]

    def permission_of(self, name: str) -> Permission:
        return self._lookup(name).permission

    def _lookup(self, name: str) -> RegisteredTool:
        if name not in self._tools:
            raise PermissionDeniedError(f"Unknown tool: {name}")
        return self._tools[name]

    def _authorise(self, entry: RegisteredTool, args: dict[str, Any], token: str | None) -> None:
        if entry.permission != "write":
            return
        run_id = str(args.get("run_id", ""))
        if not token or not self._verifier.consume_approval_token(run_id, token):
            raise PermissionDeniedError(
                f"{entry.tool.name} requires a valid human approval token for run {run_id}"
            )

    def call(
        self,
        name: str,
        args: dict[str, Any],
        record: Callable[[ToolCallRecord], None] | None = None,
        approval_token: str | None = None,
    ) -> Any:
        entry = self._lookup(name)
        self._authorise(entry, args, approval_token)
        started = time.perf_counter()
        result = entry.tool.invoke(args)
        if record is not None:
            record(
                ToolCallRecord(
                    tool=name,
                    permission=entry.permission,
                    input=args,
                    output_summary=entry.summarise(result),
                    duration_ms=round((time.perf_counter() - started) * 1000),
                )
            )
        return result
