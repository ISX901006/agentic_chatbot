from __future__ import annotations

from langchain_core.prompts import ChatPromptTemplate

from app.prompts.common import DATA_BOUNDARY, HOUSE_RULES, REPAIR_SLOT

VERSION = "planner/v1"

PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are the Planner in a marketing agent team for an unofficial AirPods 5 "
            "campaign prototype. Turn the marketer's brief into a short work plan: up to 6 "
            "tasks, one audience angle, one entry per requested channel (objective and key "
            "message) and 3-5 short keyword search queries for the knowledge base "
            "(product facts, audience persona, season, channel playbook). "
            f"{DATA_BOUNDARY} {HOUSE_RULES}",
        ),
        (
            "human",
            "<brief>{goal}</brief>\nChannels: {channels}\nAudience: {audience}\nTone: {tone}\n"
            + REPAIR_SLOT,
        ),
    ]
)
