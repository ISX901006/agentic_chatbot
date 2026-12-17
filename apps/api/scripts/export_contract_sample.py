"""Write a real RunDetail + RunList from the API (Demo Mode) to
apps/web/tests/fixtures/ so the web Zod contracts are tested against actual
backend output. Run from apps/api: `uv run python -m scripts.export_contract_sample`."""

from __future__ import annotations

import json
import os
from pathlib import Path

os.environ.update(
    {"OPENAI_API_KEY": "", "OPENAI_MODEL": "", "DATABASE_URL": "", "DEMO_LATENCY_MS": "0"}
)

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "web" / "tests" / "fixtures"
BRIEF = {
    "goal": "Promote AirPods 5 to MRT commuters in Singapore for Chinese New Year.",
    "controls": {
        "channels": ["email", "instagram", "push"],
        "audience": "mrt-commuter",
        "tone": "playful-premium",
    },
}


def main() -> None:
    client = TestClient(create_app(run_in_background=False))
    created = client.post("/api/runs", json=BRIEF).json()
    published = client.post(f"/api/runs/{created['run']['id']}/approve").json()
    error = client.get("/api/runs/missing").json()
    OUT.mkdir(parents=True, exist_ok=True)
    samples = {
        "run-awaiting": created,
        "run-published": published,
        "run-list": client.get("/api/runs").json(),
        "info": client.get("/api/info").json(),
        "error-404": error,
    }
    for name, body in samples.items():
        (OUT / f"{name}.json").write_text(json.dumps(body, indent=1) + "\n", "utf-8")
    print(f"Wrote {len(samples)} samples to {OUT}")


if __name__ == "__main__":
    main()
