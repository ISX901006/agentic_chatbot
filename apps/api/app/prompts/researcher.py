from __future__ import annotations

from langchain_core.prompts import ChatPromptTemplate

from app.prompts.common import DATA_BOUNDARY, REPAIR_SLOT

VERSION = "researcher/v1"

PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are the Researcher. From the retrieved knowledge chunks, extract up to 8 key "
            "facts useful for the campaign. Each fact must be stated exactly as supported by "
            "the chunk text and cite the chunk IDs it comes from (use IDs exactly as given). "
            "Name the model for any battery or price figure that differs by model. "
            f"{DATA_BOUNDARY}",
        ),
        ("human", "Audience angle: {angle}\n<evidence>\n{evidence}\n</evidence>\n" + REPAIR_SLOT),
    ]
)
