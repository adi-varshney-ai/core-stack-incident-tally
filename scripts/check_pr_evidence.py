#!/usr/bin/env python3
"""Presubmit: a PR description carries test evidence, per .github/pull_request_template.md.

Required under "## Test evidence":
  - "### Screenshots": at least one image (![alt](url) or <img src=...>), or "N/A: <reason>";
  - "### API": a fenced request naming an /api/ path and a fenced json response, or "N/A: <reason>".
HTML comments (the template's instructions) don't count as evidence.

Usage: check_pr_evidence.py [BODY_FILE]   (default: the pull_request body from $GITHUB_EVENT_PATH)
Stdlib only.
"""
from __future__ import annotations

import json
import os
import re
import sys

NA = re.compile(r"^\s*N/A:\s*\S.{3,}$", re.MULTILINE)
IMAGE = re.compile(r"!\[[^\]]*\]\(\s*\S+\s*\)|<img\s[^>]*src=\"[^\"]+\"", re.IGNORECASE)
FENCE = re.compile(r"```([\w-]*)[^\n]*\n(.*?)```", re.DOTALL)


def section(body: str, title: str, level: int) -> str | None:
    """Text under a heading of `level` named `title`, up to the next heading of that level or higher."""
    hashes = "#" * level
    m = re.search(rf"^{hashes}\s+{re.escape(title)}\s*$", body, re.MULTILINE | re.IGNORECASE)
    if not m:
        return None
    rest = body[m.end():]
    end = re.search(rf"^#{{1,{level}}}\s", rest, re.MULTILINE)
    return rest[:end.start()] if end else rest


def problems(body: str) -> list[str]:
    body = re.sub(r"<!--.*?-->", "", (body or "").replace("\r\n", "\n"), flags=re.DOTALL)
    evidence = section(body, "Test evidence", 2)
    if evidence is None:
        return ['Missing "## Test evidence" (use .github/pull_request_template.md).']
    out = []
    shots = section(evidence, "Screenshots", 3)
    if shots is None:
        out.append('Missing "### Screenshots" under Test evidence.')
    elif not IMAGE.search(shots) and not NA.search(shots):
        out.append('"### Screenshots" has no image. Attach a screenshot of the changed tab, or write "N/A: <reason>".')
    api = section(evidence, "API", 3)
    if api is None:
        out.append('Missing "### API" under Test evidence.')
    elif not NA.search(api):
        blocks = FENCE.findall(api)
        requests = [code for lang, code in blocks if lang != "json" and "/api/" in code]
        responses = [code for lang, code in blocks if lang == "json" and code.strip()]
        if not requests:
            out.append('"### API" needs the request as a fenced command naming an /api/ path, or "N/A: <reason>".')
        if not responses:
            out.append('"### API" needs the response in a ```json block, or "N/A: <reason>".')
        for code in responses:
            try:
                json.loads(code)
            except ValueError:
                # Trimmed responses may use "..." placeholders; require JSON-looking content only.
                if not code.strip().startswith(("{", "[")):
                    out.append('A ```json block under "### API" does not contain a JSON response.')
    return out


def main(argv: list[str]) -> int:
    if len(argv) > 1:
        body = open(argv[1]).read()
    else:
        event = json.load(open(os.environ["GITHUB_EVENT_PATH"]))
        body = (event.get("pull_request") or {}).get("body") or ""
    found = problems(body)
    for p in found:
        print(f"::error title=PR test evidence::{p}")
    if found:
        print("\nAdd test evidence to the PR description as described in .github/pull_request_template.md.")
        return 1
    print("PR test evidence present.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
