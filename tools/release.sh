#!/usr/bin/env bash
# Cut a release: one version, one changelog entry, one commit, one tag.
#
#   bash tools/release.sh 0.2.0            # prepare the release and commit it
#   bash tools/release.sh 0.2.0 --dry-run  # show what it would change, touch nothing
#   bash tools/release.sh 0.2.0 --push     # commit, tag, and push both to origin
#
# The root `package.json` is the only place a version is written: the web bundle reads it at build
# time (`vite.config.ts`), the desktop build stamps it into the binary (`tools/desktop/build.sh`),
# and the app footer shows it. This script is the only thing that should write it.
#
# `.github/workflows/release.yml` takes over from the tag: it builds the portable executable and
# publishes it as a GitHub release, with the changelog entry as the description. Cutting a release
# therefore needs no asset upload from the machine that prepares it.
set -euo pipefail

cd "${0%/*}/.."
. tools/lib.sh

VERSION=""
DRY_RUN=0
PUSH=0

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    --push)
      PUSH=1
      shift
      ;;
    -h | --help)
      sed -n '2,20p' "${0}" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      VERSION="${1#v}"
      shift
      ;;
  esac
done

if [ -z "$VERSION" ]; then
  echo "usage: bash tools/release.sh <version> [--dry-run] [--push]" >&2
  exit 2
fi

if ! printf '%s' "$VERSION" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; then
  echo "A release is a semver number without the leading v, for example 0.2.0 (got '$VERSION')." >&2
  exit 2
fi

require python3 "https://www.python.org"
require git "https://git-scm.com"

TAG="v$VERSION"
TODAY="$(date -u +%Y-%m-%d)"
CURRENT="$(python3 -c 'import json;print(json.load(open("package.json"))["version"])')"

if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
  echo "Tag $TAG already exists." >&2
  exit 1
fi

if [ -n "$(git status --porcelain)" ]; then
  echo "The working tree is not clean: commit or stash first, so the tag points at a release." >&2
  exit 1
fi

step() { printf '\n== %s\n' "$1"; }

step "Changelog: $CURRENT -> $VERSION"
# The changelog keeps an `## [Unreleased]` heading between releases; the release closes it and opens
# a fresh one, so a contributor can always add to the next version without touching this script.
if ! grep -q "^## \[Unreleased\]" CHANGELOG.md; then
  python3 - "$TODAY" <<'PY'
import io
import sys

today = sys.argv[1]
path = "CHANGELOG.md"
text = io.open(path, encoding="utf-8").read()
marker = "## ["
index = text.index(marker)
blank = "## [Unreleased]\n\n## [" + today + "]"
text = text[:index] + blank + text[index + len(marker) :]
io.open(path, "w", encoding="utf-8").write(text)
PY
fi

python3 - "$VERSION" "$TODAY" "${DRY_RUN}" <<'PY'
import io
import re
import sys

version, today, dry_run = sys.argv[1], sys.argv[2], sys.argv[3] == "1"

path = "CHANGELOG.md"
text = io.open(path, encoding="utf-8").read()

# Close the pending section: `## [Unreleased]` becomes `## [X.Y.Z] — today`, and a fresh
# `## [Unreleased]` opens above it.
closed, count = re.subn(
    r"^## \[Unreleased\]\s*$",
    f"## [Unreleased]\n\n## [{version}] — {today}\n",
    text,
    count=1,
    flags=re.MULTILINE,
)
if count == 0:
    sys.exit("CHANGELOG.md has no '## [Unreleased]' heading to close.")

# The link block at the bottom gains the new tag, and the unreleased compare link moves up.
if f"[{version}]: " not in closed:
    unreleased_link = re.search(r"^\[Unreleased\]: .*$", closed, flags=re.MULTILINE)
    tag_line = f"[{version}]: https://github.com/Lasout/PVScale/releases/tag/v{version}"
    if unreleased_link is not None:
        previous = unreleased_link.group(0).split("/tag/")[-1] if "/tag/" in unreleased_link.group(0) else ""
        updated = f"[Unreleased]: https://github.com/Lasout/PVScale/compare/v{version}...master"
        closed = closed.replace(unreleased_link.group(0), f"{updated}\n{tag_line}")
    else:
        closed = f"{closed.rstrip()}\n{tag_line}\n"

if not dry_run:
    io.open(path, "w", encoding="utf-8").write(closed)

print(f"CHANGELOG.md: closed [Unreleased] as [{version}] — {today}")
PY

step "Version: $CURRENT -> $VERSION"
python3 - "$VERSION" "${DRY_RUN}" <<'PY'
import io
import json
import sys

version, dry_run = sys.argv[1], sys.argv[2] == "1"
path = "package.json"
text = io.open(path, encoding="utf-8").read()
manifest = json.loads(text)
manifest["version"] = version

# Rewritten by hand rather than re-dumped: the file's comments and key order are part of the repo.
updated, count = __import__("re").subn(r'("version":\s*)"[^"]*"', rf'\g<1>"{version}"', text, count=1)
if count != 1:
    sys.exit("package.json has no version field to rewrite.")

if not dry_run:
    io.open(path, "w", encoding="utf-8").write(updated)

print(f'package.json: "version": "{version}"')
PY

if [ "$DRY_RUN" -eq 1 ]; then
  step "Dry run"
  git diff --stat
  echo
  echo "Nothing was committed. Without --dry-run this would run:"
  echo "  git commit -m 'chore(release): $TAG'"
  echo "  git tag -a $TAG -m 'PVScale $VERSION'"
  [ "$PUSH" -eq 1 ] && echo "  git push origin master && git push origin $TAG"
  exit 0
fi

step "Commit and tag"
git add CHANGELOG.md package.json
git commit -m "chore(release): $TAG

Generated by Mistral Vibe.
Co-Authored-By: Mistral Vibe <vibe@mistral.ai>"
git tag -a "$TAG" -m "PVScale $VERSION

Made with <3 by Lasout and AI"

step "Done"
printf 'tag %s on %s\n' "$TAG" "$(git rev-parse --short HEAD)"
if [ "$PUSH" -eq 1 ]; then
  git push origin master
  git push origin "$TAG"
  echo "pushed: .github/workflows/release.yml builds and publishes the executable from the tag"
else
  echo "next: git push origin master && git push origin $TAG"
  echo "      the tag starts .github/workflows/release.yml, which publishes the release"
fi
