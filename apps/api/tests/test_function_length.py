from __future__ import annotations

from pathlib import Path

from scripts.check_function_length import violations


def test_flags_function_over_limit(tmp_path: Path) -> None:
    body = "\n".join(f"    x{i} = {i}" for i in range(71))
    f = tmp_path / "long.py"
    f.write_text(f"def long_fn():\n{body}\n", encoding="utf-8")
    assert len(violations(f)) == 1


def test_blank_and_comment_lines_are_not_counted(tmp_path: Path) -> None:
    body = "\n".join("    # note\n\n    pass" for _ in range(30))
    f = tmp_path / "ok.py"
    f.write_text(f"def ok_fn():\n{body}\n", encoding="utf-8")
    assert violations(f) == []
