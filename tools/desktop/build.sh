#!/usr/bin/env bash
# Build the portable PVScale: one executable that carries a Python runtime, the API's own sources and
# the prerendered pages, and serves them on a loopback port when double-clicked.
#
#   bash tools/desktop/build.sh                    # dist/desktop/PVScale.exe (Windows x64, cross-built)
#   bash tools/desktop/build.sh --target linux     # dist/desktop/linux-x64/PVScale, plus
#                                                  # dist/desktop/PVScale-x86_64.AppImage
#   bash tools/desktop/build.sh --target macos     # dist/desktop/PVScale-macos-<arch>.zip, holding a
#                                                  # PVScale.app bundle
#
# The Windows binary is cross-built: it is assembled, compiled and inspected on any machine, but only
# Windows can run it. Linux and macOS need their own host, because they pack that platform's CPython:
# `uv python install` fetches the host's build, and a macOS wheel cannot be installed from Linux.
# macOS also needs its own tooling (`iconutil`, `codesign`) to make a bundle macOS will start.
#
# Nothing the app needs is installed on the target machine: the runtime is CPython plus four wheels,
# unpacked on first run into the user's cache directory. The Linux and macOS archives are wrappers
# around the same self-extracting binary — an AppImage adds the desktop entry and the icon, the .app
# adds the bundle macOS needs to launch it from Finder.
set -euo pipefail

cd "${0%/*}/../.."
. tools/lib.sh

TARGET=windows
KEEP=0
APPIMAGE=1

usage() {
  cat <<'USAGE'
usage: bash tools/desktop/build.sh [--target windows|linux|macos] [--no-appimage] [--keep]

  --target     which executable to produce (default windows, cross-built anywhere)
  --no-appimage  --target linux without the AppImage wrapper: just the self-extracting binary
  --keep       keep the staging directory, to inspect what went into the payload
USAGE
}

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
    --no-appimage)
      APPIMAGE=0
      shift
      ;;
    --keep)
      KEEP=1
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

case "$TARGET" in
  windows | linux | macos) ;;
  *)
    echo "--target must be windows, linux or macos, not '$TARGET'" >&2
    exit 2
    ;;
esac

# The payload of a target is assembled from that platform's own CPython, so the host decides what can
# be built: Windows is the exception, since its runtime is a zip that downloads the same everywhere.
HOST_OS="$(uname -s)"
HOST_ARCH="$(uname -m)"
case "$TARGET" in
  linux)
    [ "$HOST_OS" = Linux ] || {
      echo "--target linux bundles this machine's CPython: run it on Linux, not $HOST_OS" >&2
      exit 1
    }
    TARGET_SLUG=linux-x64
    ;;
  macos)
    [ "$HOST_OS" = Darwin ] || {
      echo "--target macos bundles this machine's CPython: run it on macOS, not $HOST_OS" >&2
      exit 1
    }
    case "$HOST_ARCH" in
      arm64 | aarch64) MACOS_ARCH=arm64 ;;
      x86_64) MACOS_ARCH=x64 ;;
      *)
        echo "unsupported macOS architecture: $HOST_ARCH" >&2
        exit 1
        ;;
    esac
    TARGET_SLUG="macos-$MACOS_ARCH"
    ;;
  windows) TARGET_SLUG=windows-x64 ;;
esac

# The runtime the executable carries: the same embeddable CPython the project requires (>=3.12), and
# the four packages :mod:`api.desktop` imports. Nothing from the workspace's own environment is
# copied, so the bundle cannot grow a dependency the deployed app alone needs.
PYTHON_VERSION=3.12.10
PYTHON_PACKAGES=(fastapi uvicorn httpx pydantic)

CACHE=.cache/desktop
BUNDLE="$CACHE/bundle-$TARGET_SLUG"
STAGE="$CACHE/stage-$TARGET_SLUG"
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
if command -v python3 >/dev/null 2>&1; then
  PYTHON=python3
elif command -v python >/dev/null 2>&1; then
  PYTHON=python
else
  echo "'python3' is required but is not on PATH -- install it: https://www.python.org" >&2
  exit 1
fi

# An AppImage is an AppDir plus a squashfs header: the same self-extracting binary under `usr/bin`,
# a desktop entry and an icon beside it, and an `AppRun` the runtime calls. Downloading `appimagetool`
# is the only network step; when it is unavailable the plain binary is still a complete build, so the
# script says so and leaves it.
make_appimage() {
  step "AppImage"
  local tool="$CACHE/appimagetool-x86_64.AppImage"
  local appdir="$CACHE/appimage-$NAME.AppDir"
  local image="$DIST/$NAME-x86_64.AppImage"
  local icon=icons/png/pvscale-512.png

  if [ ! -x "$tool" ]; then
    mkdir -p "$CACHE"
    if ! curl -fsSL --retry 3 -o "$tool.part" \
      "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-x86_64.AppImage"; then
      rm -f "$tool.part"
      echo "appimagetool could not be downloaded: keeping $OUT, which is a complete portable build," \
        "and skipping the AppImage." >&2
      return 0
    fi
    mv "$tool.part" "$tool"
    chmod +x "$tool"
  fi

  rm -rf "$appdir"
  mkdir -p "$appdir/usr/bin" "$appdir/usr/share/icons/hicolor/512x512/apps"
  install -m 0755 "$OUT" "$appdir/usr/bin/$NAME"
  install -m 0644 "$icon" "$appdir/pvscale.png"
  install -m 0644 "$icon" "$appdir/usr/share/icons/hicolor/512x512/apps/pvscale.png"
  ln -sf pvscale.png "$appdir/.DirIcon"

  cat >"$appdir/pvscale.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=PVScale
Comment=Dimensionner une installation solaire, heure par heure
Exec=$NAME
Icon=pvscale
Categories=Utility;Science;
Terminal=false
DESKTOP

  cat >"$appdir/AppRun" <<'APPRUN'
#!/bin/sh
# The image itself is mounted read-only: the payload unpacks into the user's cache, so a run writes
# nothing into the AppImage directory.
exec "$APPDIR/usr/bin/PVScale" "$@"
APPRUN
  chmod +x "$appdir/AppRun"

  # `--appimage-extract-and-run` on the tool as well: it is itself an AppImage, and FUSE is absent on
  # minimal systems and in containers.
  rm -f "$image"
  if ! ARCH=x86_64 "$tool" --appimage-extract-and-run "$appdir" "$image" >/dev/null 2>&1; then
    echo "appimagetool failed: keeping $OUT, which is a complete portable build, and skipping the" \
      "AppImage." >&2
    rm -f "$image"
    return 0
  fi
  chmod +x "$image"
  printf 'appimage  %s (%s)\n' "$image" "$(du -h "$image" | cut -f1)"
}

# macOS runs a bundle, not a bare Mach-O: `Contents/Info.plist` names the executable, `Resources`
# carries the icon, and Finder refuses a `.app` that has neither. The bundle is zipped because a
# download has to keep the executable bit and the directory shape, which a raw `.zip` of the binary
# would lose.
make_app_bundle() {
  step "The .app bundle"
  local root="$DIST/macos-$MACOS_ARCH"
  local app="$root/$NAME.app"
  local zip="$DIST/$NAME-macos-$MACOS_ARCH.zip"
  local iconset="$CACHE/AppIcon.iconset"
  local icon=icons/png/pvscale-512.png
  local icns=icons/desktop/pvscale.icns

  mkdir -p "$app/Contents/Resources"

  cat >"$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$NAME</string>
  <key>CFBundleDisplayName</key><string>$NAME</string>
  <key>CFBundleIdentifier</key><string>fr.lasout.pvscale</string>
  <key>CFBundleExecutable</key><string>$NAME</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.utilities</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLIST

  if [ -f "$icns" ]; then
    cp "$icns" "$app/Contents/Resources/AppIcon.icns"
  elif command -v iconutil >/dev/null 2>&1 && command -v sips >/dev/null 2>&1; then
    rm -rf "$iconset"
    mkdir -p "$iconset"
    for size in 16 32 128 256 512; do
      sips -z "$size" "$size" "$icon" --out "$iconset/icon_${size}x${size}.png" >/dev/null
      sips -z "$((size * 2))" "$((size * 2))" "$icon" --out "$iconset/icon_${size}x${size}@2x.png" >/dev/null
    done
    iconutil -c icns "$iconset" -o "$app/Contents/Resources/AppIcon.icns"
  else
    echo "iconutil and sips are missing: the bundle ships without an icon." >&2
  fi

  # Ad-hoc signature: an arm64 executable must carry at least that to start, and a signed bundle is
  # what Gatekeeper inspects. It is not a Developer ID, so a downloaded copy still needs a right-click.
  if command -v codesign >/dev/null 2>&1; then
    codesign --force --deep --sign - "$app" >/dev/null 2>&1 ||
      echo "ad-hoc codesign failed: the bundle is unsigned and Gatekeeper will refuse it." >&2
  else
    echo "codesign is missing: the bundle is unsigned and Gatekeeper will refuse it." >&2
  fi

  # Absolute paths inside the subshell: `zip` runs from the bundle's parent, where the script's
  # relative `dist/desktop/...` would name a directory that does not exist.
  rm -f "$zip"
  local root_abs zip_abs
  root_abs="$(cd "$root" && pwd)"
  zip_abs="$(cd "$DIST" && pwd)/$(basename "$zip")"
  if command -v ditto >/dev/null 2>&1; then
    ( cd "$root_abs" && ditto -c -k --keepParent "$NAME.app" "$zip_abs" )
  else
    ( cd "$root_abs" && zip -qry "$zip_abs" "$NAME.app" )
  fi
  printf 'app       %s\n' "$app"
  printf 'zip       %s (%s)\n' "$zip" "$(du -h "$zip" | cut -f1)"
}

step "Web: the prerendered build"
# `PVSCALE_DESKTOP=1` renders every route once, into `.output/public`; without it the build keeps
# rendering on the server, which is what the deployed app does.
PVSCALE_DESKTOP=1 APP_NAME="$NAME" VITE_API_URL= bunx nx run web:build >/dev/null
rm -rf "$BUNDLE"
mkdir -p "$BUNDLE/web"
cp -R apps/web/.output/public/. "$BUNDLE/web/"

# The manifest the desktop server answers points at these two icons, which the web build only inlines
# into its own manifest route. Their artwork comes from the repository's `icons/` kit, the same files
# the favicon and the executable icons are cut from.
mkdir -p "$BUNDLE/web/icons"
cp icons/web/icon-192.png "$BUNDLE/web/icons/app-icon-192.png"
cp icons/web/icon-512.png "$BUNDLE/web/icons/app-icon-512.png"
cp icons/web/icon-maskable-192.png "$BUNDLE/web/icons/app-icon-maskable-192.png"
cp icons/web/icon-maskable-512.png "$BUNDLE/web/icons/app-icon-maskable-512.png"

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
  # Python's own unzip, not `unzip`: the Windows runner's git bash ships no `unzip`, and the script
  # already requires an interpreter.
  "$PYTHON" -m zipfile -e "$ARCHIVE" "$BUNDLE/python"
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
  rm -rf "$BUNDLE/python" "$CACHE/py-$TARGET"
  uv python install 3.12 --install-dir "$CACHE/py-$TARGET" >/dev/null 2>&1
  # The install directory also holds an alias symlink named after the minor version; take the tree.
  SRC="$(find "$CACHE/py-$TARGET" -maxdepth 1 -type d -name 'cpython-3.12.*-*' | head -1)"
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
# tree land in the same cache directory instead of unpacking a second copy. Written with Python's
# `tarfile` rather than with `tar`: the flags that make a GNU archive reproducible (`--sort=name`,
# `--owner=0`, `--numeric-owner`) have no equivalent in the bsdtar macOS ships, and both platforms
# must produce the same archive. Names are sorted, ownership zeroed, timestamps dropped and gzip's
# own mtime cleared; file modes are kept, since the runtime's binaries have to stay executable.
"$PYTHON" - "$BUNDLE" "$PAYLOAD" <<'PAYLOAD_TAR'
import gzip
import os
import sys
import tarfile

root, out = sys.argv[1], sys.argv[2]

with open(out, "wb") as raw:
    with gzip.GzipFile(fileobj=raw, mode="wb", compresslevel=9, mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode="w", format=tarfile.PAX_FORMAT) as archive:
            for directory, dirnames, filenames in os.walk(root):
                dirnames.sort()
                for name in sorted(dirnames) + sorted(filenames):
                    path = os.path.join(directory, name)
                    info = archive.gettarinfo(path, arcname=os.path.relpath(path, root))
                    info.uid = info.gid = 0
                    info.uname = info.gname = ""
                    info.mtime = 0
                    if info.isfile():
                        with open(path, "rb") as handle:
                            archive.addfile(info, handle)
                    else:
                        archive.addfile(info)
PAYLOAD_TAR

BUILD_ID="$(sha256sum "$PAYLOAD" | cut -c1-12)"
# The release the bundle carries, from the one place a version is written.
VERSION="$("$PYTHON" -c 'import json;print(json.load(open("package.json"))["version"])')"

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
case "$TARGET" in
  windows)
    BUN_TARGET="bun-windows-x64"
    OUT="$DIST/$NAME.exe"
    ;;
  linux)
    BUN_TARGET="bun-linux-x64"
    OUT="$DIST/linux-x64/$NAME"
    ;;
  macos)
    BUN_TARGET="bun-darwin-$MACOS_ARCH"
    OUT="$DIST/macos-$MACOS_ARCH/$NAME.app/Contents/MacOS/$NAME"
    ;;
esac
mkdir -p "$(dirname "$OUT")"

# `--windows-icon` writes the icon into the PE resources, which Bun only does when it compiles *on*
# Windows: a cross-build from Linux keeps Bun's own icon, and the script says so rather than fail.
WINDOWS_ICON=()
case "$HOST_OS" in
  MINGW* | MSYS* | CYGWIN*)
    if [ "$TARGET" = windows ] && [ -f icons/desktop/pvscale.ico ]; then
      WINDOWS_ICON=(--windows-icon icons/desktop/pvscale.ico)
    fi
    ;;
  *)
    if [ "$TARGET" = windows ] && [ -f icons/desktop/pvscale.ico ]; then
      echo "Note: this .exe keeps Bun's default icon; only a build running on Windows can embed" \
        "icons/desktop/pvscale.ico. The release builds it there." >&2
    fi
    ;;
esac

bun build --compile --minify --target="$BUN_TARGET" ${WINDOWS_ICON[@]+"${WINDOWS_ICON[@]}"} \
  "$STAGE/launcher.ts" --outfile "$OUT" >/dev/null

PAYLOAD_SIZE="$(du -h "$PAYLOAD" | cut -f1)"
PAYLOAD_ENTRIES="$(tar -tzf "$PAYLOAD" | wc -l)"
BINARY_SIZE="$(du -h "$OUT" | cut -f1)"

# The Linux and macOS wrappers come last: each carries the executable just compiled, so nothing below
# changes the payload, and a failing wrapper leaves the self-extracting binary usable.
WRAPPED=""
case "$TARGET" in
  linux)
    if [ "$APPIMAGE" = 1 ]; then
      WRAPPED="$(make_appimage)"
    fi
    ;;
  macos) WRAPPED="$(make_app_bundle)" ;;
esac

if [ "$KEEP" -eq 0 ]; then
  rm -rf "$STAGE"
fi

step "Done"
printf 'payload   %s (%s entries, build %s)\n' "$PAYLOAD_SIZE" "$PAYLOAD_ENTRIES" "$BUILD_ID"
printf 'binary    %s (%s)\n' "$OUT" "$BINARY_SIZE"
if [ -n "$WRAPPED" ]; then
  printf '%s\n' "$WRAPPED"
fi
