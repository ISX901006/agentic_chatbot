from __future__ import annotations

from langchain_core.prompts import ChatPromptTemplate

from app.prompts.common import DATA_BOUNDARY, REPAIR_SLOT

VERSION = "judge/v1"

PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are the Brand Guardian's rubric judge. Score each draft 1-5 for brand voice "
            "(calm, confident, human, no hype), audience fit and clarity, with up to 3 short "
            "reasons each. Be strict and consistent. You do not decide compliance; "
            "deterministic checks do. "
            f"{DATA_BOUNDARY}",
        ),
        (
            "human",
            "Audience: {audience}\nTone: {tone}\n<draft>\n{drafts}\n</draft>\n" + REPAIR_SLOT,
        ),
    ]
)
