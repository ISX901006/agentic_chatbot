"""OpenAI chat model via langchain-openai, structured output via
`with_structured_output` (function calling; parsed into the Pydantic schema)."""

from __future__ import annotations

from typing import Any, TypeVar, cast

from langchain_core.prompts import ChatPromptTemplate
from langchain_openai import ChatOpenAI
from pydantic import BaseModel

from app.domain.models import ProviderMode
from app.settings import Settings

T = TypeVar("T", bound=BaseModel)


class OpenAIProvider:
    def __init__(self, settings: Settings) -> None:
        self._model = settings.openai_model
        # Temperature is only sent when configured: newer reasoning models accept
        # only their default and reject any other value.
        optional: dict[str, Any] = {}
        if settings.openai_temperature is not None:
            optional["temperature"] = settings.openai_temperature
        self._chat = ChatOpenAI(
            model=settings.openai_model,
            openai_api_key=settings.openai_api_key,
            request_timeout=settings.step_timeout_s,
            max_retries=1,  # one transport retry; schema repair is handled by the agent
            **optional,
        )

    @property
    def mode(self) -> ProviderMode:
        return "openai"

    @property
    def model_name(self) -> str | None:
        return self._model

    def structured(
        self,
        schema: type[T],
        prompt: ChatPromptTemplate,
        variables: dict[str, str],
        context: dict[str, Any],
    ) -> T:
        chain = prompt | self._chat.with_structured_output(schema, method="function_calling")
        return cast(T, chain.invoke(variables))
