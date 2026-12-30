#!/usr/bin/env bash
# Publish screenshots for a PR description: commits them to the `pr-evidence` branch (an orphan branch
# that holds only evidence images, never merged) under pr-<number>/, and prints Markdown to paste into
# the "### Screenshots" section. Viewers need read access to this repository; the images render on
# github.com but not inline in the GitHub mobile app (a limitation of the app for private repos).
#
#   scripts/pr_evidence.sh <pr-number> image.png [more.png ...]
set -euo pipefail
pr="$1"; shift
[[ "$pr" =~ ^[0-9]+$ ]] && [ "$#" -gt 0 ] || { echo "usage: $0 <pr-number> image.png [...]" >&2; exit 2; }
repo_url="$(git remote get-url origin)"
slug="$(echo "$repo_url" | sed -E 's#(git@github.com:|https://github.com/)##; s#\.git$##')"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
if git ls-remote --exit-code --heads origin pr-evidence >/dev/null 2>&1; then
  git clone --quiet --depth 1 --branch pr-evidence "$repo_url" "$work/ev"
else
  git init --quiet -b pr-evidence "$work/ev"
  git -C "$work/ev" remote add origin "$repo_url"
fi
mkdir -p "$work/ev/pr-$pr"
for img in "$@"; do cp "$img" "$work/ev/pr-$pr/"; done
git -C "$work/ev" add "pr-$pr"
git -C "$work/ev" commit --quiet -m "Evidence for #$pr"
git -C "$work/ev" push --quiet origin pr-evidence
for img in "$@"; do
  name="$(basename "$img")"
  echo "![${name%.*}](https://github.com/$slug/blob/pr-evidence/pr-$pr/$name?raw=true)"
done
