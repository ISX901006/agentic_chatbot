"""Layer 1 (schema): structured output parsed into Pydantic. On a validation
error the agent retries ONCE with the error fed back (repair); if it still
fails, SchemaFailureError is raised and the step fails visibly (no fake text)."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, TypeVar

from langchain_core.exceptions import OutputParserException
from langchain_core.prompts import ChatPromptTemplate
from pydantic import BaseModel, ValidationError

from app.agents.recorder import StepHandle
from app.domain.models import ValidationLayerResult
from app.providers.base import LlmProvider

T = TypeVar("T", bound=BaseModel)
SCHEMA_ERRORS = (ValidationError, OutputParserException, ValueError)


class SchemaFailureError(Exception):
    """Structured output still invalid after one repair attempt."""


def _short(exc: BaseException) -> str:
    return str(exc).replace("\n", " ")[:300]


def call_structured(
    provider: LlmProvider,
    handle: StepHandle,
    schema: type[T],
    prompt: ChatPromptTemplate,
    variables: dict[str, str],
    context: dict[str, Any],
    validate: Callable[[T], None] | None = None,
) -> T:
    def attempt(note: str) -> T:
        result = provider.structured(schema, prompt, {**variables, "repair_note": note}, context)
        if validate is not None:
            validate(result)
        return result

    try:
        result = attempt("")
        handle.layer(_layer("pass", [f"{schema.__name__} parsed and validated"]))
        return result
    except SCHEMA_ERRORS as first:
        note = f"Your previous output failed validation: {_short(first)}. Return valid output."
        try:
            result = attempt(note)
        except SCHEMA_ERRORS as second:
            handle.layer(_layer("fail", [f"Invalid after repair retry: {_short(second)}"]))
            raise SchemaFailureError(f"{schema.__name__} invalid after one repair") from second
        handle.layer(_layer("warn", [f"Repaired after: {_short(first)}"]))
        return result


def _layer(status: str, details: list[str]) -> ValidationLayerResult:
    return ValidationLayerResult.model_validate(
        {"layer": 1, "name": "Schema", "status": status, "details": details}
    )
