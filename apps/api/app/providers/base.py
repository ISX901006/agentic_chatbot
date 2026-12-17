"""LlmProvider protocol: the only way agents talk to a language model.

`structured` renders a versioned ChatPromptTemplate with string variables and
returns an instance of a Pydantic schema. `context` carries typed objects the
deterministic mock uses instead of an LLM (ignored by the OpenAI provider).
"""

from __future__ import annotations

from typing import Any, Protocol, TypeVar

from langchain_core.prompts import ChatPromptTemplate
from pydantic import BaseModel

from app.domain.models import ProviderMode

T = TypeVar("T", bound=BaseModel)


class LlmProvider(Protocol):
    @property
    def mode(self) -> ProviderMode: ...

    @property
    def model_name(self) -> str | None: ...

    def structured(
        self,
        schema: type[T],
        prompt: ChatPromptTemplate,
        variables: dict[str, str],
        context: dict[str, Any],
    ) -> T: ...
