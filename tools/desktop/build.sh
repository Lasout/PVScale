#!/usr/bin/env bash
# Build the portable PVScale: one executable that carries a Python runtime, the API's own sources and
# the prerendered pages, and serves them on a loopback port when double-clicked.
#
#   bash tools/desktop/build.sh                 # dist/desktop/PVScale.exe (Windows x64)
#   bash tools/desktop/build.sh --target linux  # dist/desktop/linux-x64/PVScale (the same bundle,
#                                               # built here, to check it end to end)
#
# The Windows binary is cross-built: it is assembled, compiled and inspected on a Linux machine, but
# only Windows can run it. The Linux build exists for exactly that reason — it exercises the same
# archive, the same launcher and the same server, so a broken bundle is caught before it is sent to
# someone.
#
# Nothing the app needs is installed on the target machine: the runtime is CPython's embeddable
# distribution plus four wheels, unpacked on first run into the user's cache directory.
set -euo pipefail

cd "${0%/*}/../.."
. tools/lib.sh

TARGET=windows
KEEP=0

while [ $# -gt 0 ]; do
  case "$1" in
    --target)
      TARGET="${2:-}"
      shift 2
      ;;
    --target=*)
      TARGET="${1#*=}"
      shift
      ;;
    --keep)
      KEEP=1
      shift
      ;;
    *)
      echo "usage: bash tools/desktop/build.sh [--target windows|linux] [--keep]" >&2
      exit 2
      ;;
  esac
done

case "$TARGET" in
  windows | linux) ;;
  *)
    echo "--target must be windows or linux, not '$TARGET'" >&2
    exit 2
    ;;
esac

# The runtime the executable carries: the same embeddable CPython the project requires (>=3.12), and
# the four packages :mod:`api.desktop` imports. Nothing from the workspace's own environment is
# copied, so the bundle cannot grow a dependency the deployed app alone needs.
PYTHON_VERSION=3.12.10
PYTHON_PACKAGES=(fastapi uvicorn httpx pydantic)

CACHE=.cache/desktop
BUNDLE="$CACHE/bundle-$TARGET"
STAGE="$CACHE/stage-$TARGET"
DIST=dist/desktop
NAME=PVScale
PORT=8722

step() { printf '\n== %s\n' "$1"; }

# `bun build --compile` embeds Bun's own runtime in the executable, so the compiler's version decides
# the binary's size — and, in principle, its behaviour. The pinned one is therefore the only one that
# produces the file the tag describes: `tools/install.sh` downloads and verifies it into a cache, and
# this script prefers that copy over whatever `bun` the machine happens to have.
pinned_bun() {
  local required installed home cache
  required="$(sed -n 's/.*"packageManager"[[:space:]]*:[[:space:]]*"bun@\([0-9][0-9.]*\)".*/\1/p' package.json | head -n1)"
  [ -n "$required" ] || return 0
  installed="$(bun --version 2>/dev/null || true)"
  if [ "$installed" = "$required" ]; then
    return 0
  fi
  cache="${XDG_CACHE_HOME:-${HOME:+$HOME/.cache}}"
  home="$cache/mistral/bun/$required/bin"
  if [ -n "$cache" ] && [ "$("$home/bun" --version 2>/dev/null)" = "$required" ]; then
    echo "Using bun $required from $home (package.json packageManager; PATH has ${installed:-no bun})." >&2
    export PATH="$home:$PATH"
    return 0
  fi
  echo "bun $required is required (package.json packageManager); PATH has ${installed:-no bun}." \
    "Run 'bun run install-all', which downloads and verifies the pinned bun, then retry." >&2
  exit 1
}

pinned_bun

require bun "https://bun.sh"
require uv "https://docs.astral.sh/uv/"
require tar "your distribution's tar"
require python3 "https://www.python.org"

step "Web: the prerendered build"
# `PVSCALE_DESKTOP=1` renders every route once, into `.output/public`; without it the build keeps
# rendering on the server, which is what the deployed app does.
PVSCALE_DESKTOP=1 APP_NAME="$NAME" VITE_API_URL= bunx nx run web:build >/dev/null
rm -rf "$BUNDLE"
mkdir -p "$BUNDLE/web"
cp -R apps/web/.output/public/. "$BUNDLE/web/"

# The manifest the desktop server answers points at these two icons, which the web build only inlines
# into its own manifest route.
mkdir -p "$BUNDLE/web/icons"
cp apps/web/src/assets/app-icon-192.png "$BUNDLE/web/icons/app-icon-192.png"
cp apps/web/src/assets/app-icon-512.png "$BUNDLE/web/icons/app-icon-512.png"

# The pre-compressed copies nitro writes for the deployed server: this one serves the plain files.
find "$BUNDLE/web" \( -name '*.br' -o -name '*.gz' \) -delete

step "Python: the sources the API needs"
mkdir -p "$BUNDLE/app/api/routers/api/internal"
cp apps/api/src/api/__init__.py apps/api/src/api/desktop.py "$BUNDLE/app/api/"
cp -R apps/api/src/api/solar "$BUNDLE/app/api/solar"
cp apps/api/src/api/routers/__init__.py "$BUNDLE/app/api/routers/"
cp apps/api/src/api/routers/api/__init__.py "$BUNDLE/app/api/routers/api/"
# `internal` declares the empty access rule the deployed tree reads; the desktop server mounts the
# four route modules itself, so `health.py` (which imports the deployment's env and tracing) stays out.
cp apps/api/src/api/routers/api/internal/__init__.py "$BUNDLE/app/api/routers/api/internal/"
for module in tariffs location consumption studies; do
  cp "apps/api/src/api/routers/api/internal/$module.py" "$BUNDLE/app/api/routers/api/internal/"
done
# What the launcher runs: a script rather than `-m api.desktop`, so the package beside it is found
# whether or not the interpreter was told to look there.
cat >"$BUNDLE/app/pvscale.py" <<'EOF'
"""Started by the portable executable: the desktop server, for the person who double-clicked it."""

import sys

from api.desktop import main

if __name__ == "__main__":
    sys.exit(main())
EOF
find "$BUNDLE/app" -name __pycache__ -prune -exec rm -rf {} +
find "$BUNDLE/app" -name '*.py[cod]' -delete

step "Python: the runtime"
if [ "$TARGET" = windows ]; then
  ARCHIVE="$CACHE/python-$PYTHON_VERSION-embed-amd64.zip"

  if [ ! -f "$ARCHIVE" ]; then
    mkdir -p "$CACHE"
    curl -fsSL -o "$ARCHIVE.part" \
      "https://www.python.org/ftp/python/$PYTHON_VERSION/python-$PYTHON_VERSION-embed-amd64.zip"
    mv "$ARCHIVE.part" "$ARCHIVE"
  fi

  mkdir -p "$BUNDLE/python"
  unzip -q -o "$ARCHIVE" -d "$BUNDLE/python"
  SITE="$BUNDLE/python/Lib/site-packages"
  mkdir -p "$SITE"

  # `--only-binary :all:` because a target install may not compile: the wheels are the whole point.
  bash tools/uv.sh pip install --quiet --target "$SITE" \
    --python-version 3.12 --python-platform x86_64-pc-windows-msvc --only-binary :all: \
    "${PYTHON_PACKAGES[@]}"

  # The embeddable distribution is isolated: `python312._pth` is the only place it looks for modules,
  # and `import site` is off unless the file asks for it.
  PYTHON_ZIP="$(cd "$BUNDLE/python" && ls python3*.zip | head -1)"
  PTH_FILE="$BUNDLE/python/${PYTHON_ZIP%.zip}._pth"
  cat >"$PTH_FILE" <<EOF
$PYTHON_ZIP
.
Lib\\site-packages
..\\app
import site
EOF
  INTERPRETER=python/python.exe
else
  # The same four packages, for the machine that builds: a copy of the deployed set, not the
  # workspace's environment, so the local check exercises the bundle and nothing else. The
  # interpreter is a standalone CPython, which — like the embeddable distribution on Windows — keeps
  # working once moved into the archive.
  rm -rf "$BUNDLE/python" "$CACHE/py-linux"
  uv python install 3.12 --install-dir "$CACHE/py-linux" >/dev/null 2>&1
  # The install directory also holds an alias symlink named after the minor version; take the tree.
  SRC="$(find "$CACHE/py-linux" -maxdepth 1 -type d -name 'cpython-3.12.*-linux-*' | head -1)"
  mkdir -p "$BUNDLE/python"
  cp -a "$SRC/." "$BUNDLE/python/"

  # Build-time extras that a runtime does not need, and that the Windows distribution omits too.
  rm -rf "$BUNDLE/python/include" "$BUNDLE/python/share" "$BUNDLE/python/lib/tcl"* \
    "$BUNDLE/python/lib/tk"* "$BUNDLE/python/lib/itcl"* "$BUNDLE/python/lib/thread"* \
    "$BUNDLE/python/lib/python3.12/test" "$BUNDLE/python/lib/python3.12/idlelib" \
    "$BUNDLE/python/lib/python3.12/tkinter" "$BUNDLE/python/lib/python3.12/turtledemo"

  SITE="$BUNDLE/python/lib/python3.12/site-packages"
  mkdir -p "$SITE"
  bash tools/uv.sh pip install --quiet --target "$SITE" \
    --python-version 3.12 --only-binary :all: "${PYTHON_PACKAGES[@]}"
  INTERPRETER=python/bin/python3.12
fi

step "Payload"
PAYLOAD="$STAGE/payload.tar.gz"
rm -rf "$STAGE"
mkdir -p "$STAGE"
# Deterministic on purpose: the build id below is the archive's own digest, so two builds of the same
# tree land in the same cache directory instead of unpacking a second copy.
tar --sort=name --owner=0 --group=0 --numeric-owner -C "$BUNDLE" -czf "$PAYLOAD" app python web

BUILD_ID="$(sha256sum "$PAYLOAD" | cut -c1-12)"
# The release the bundle carries, from the one place a version is written.
VERSION="$(python3 -c 'import json;print(json.load(open("package.json"))["version"])')"

cat >"$STAGE/build-info.ts" <<EOF
/** Written by tools/desktop/build.sh — the identity of the runtime this binary carries. */
export const BUILD_ID = "$BUILD_ID";
export const VERSION = "$VERSION";
export const NAME = "$NAME";
export const PORT = $PORT;
export const INTERPRETER = "$INTERPRETER";
EOF

cp tools/desktop/launcher.ts "$STAGE/launcher.ts"

step "Executable"
mkdir -p "$DIST"
BUN_TARGET="bun-$TARGET-x64"
OUT="$DIST/$NAME.exe"

if [ "$TARGET" != windows ]; then
  OUT="$DIST/linux-x64/$NAME"
  mkdir -p "$(dirname "$OUT")"
fi

bun build --compile --minify --target="$BUN_TARGET" "$STAGE/launcher.ts" --outfile "$OUT" >/dev/null

PAYLOAD_SIZE="$(du -h "$PAYLOAD" | cut -f1)"
PAYLOAD_ENTRIES="$(tar -tzf "$PAYLOAD" | wc -l)"
BINARY_SIZE="$(du -h "$OUT" | cut -f1)"

if [ "$KEEP" -eq 0 ]; then
  rm -rf "$STAGE"
fi

step "Done"
printf 'payload   %s (%s entries, build %s)\n' "$PAYLOAD_SIZE" "$PAYLOAD_ENTRIES" "$BUILD_ID"
printf 'binary    %s (%s)\n' "$OUT" "$BINARY_SIZE"
