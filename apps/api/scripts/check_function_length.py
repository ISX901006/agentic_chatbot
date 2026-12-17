"""Fail CI if any Python function exceeds MAX_LINES (default 70).

Counts lines from the `def` line to the last line of the body, excluding
blank lines and comment-only lines, mirroring ESLint max-lines-per-function
(skipBlankLines, skipComments) used in apps/web.
Usage: python scripts/check_function_length.py [paths...]
"""

from __future__ import annotations

import ast
import sys
from pathlib import Path

MAX_LINES = 70


def _counted_lines(lines: list[str], start: int, end: int) -> int:
    body = lines[start - 1 : end]
    return sum(1 for ln in body if ln.strip() and not ln.strip().startswith("#"))


def violations(path: Path, max_lines: int = MAX_LINES) -> list[str]:
    source = path.read_text(encoding="utf-8")
    lines = source.splitlines()
    found: list[str] = []
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef):
            count = _counted_lines(lines, node.lineno, node.end_lineno or node.lineno)
            if count > max_lines:
                found.append(f"{path}:{node.lineno} {node.name} has {count} lines (> {max_lines})")
    return found


def main(argv: list[str]) -> int:
    roots = [Path(a) for a in argv] or [Path("app"), Path("tests"), Path("scripts")]
    files = [f for r in roots for f in ([r] if r.is_file() else sorted(r.rglob("*.py")))]
    problems = [v for f in files for v in violations(f)]
    for p in problems:
        print(p)
    print(f"checked {len(files)} files, {len(problems)} function(s) over {MAX_LINES} lines")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
