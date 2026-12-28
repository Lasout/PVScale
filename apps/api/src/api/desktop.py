"""The desktop server: the solar API and the built web app, from one process on one origin.

The deployed app is two modules behind a gateway: ``/api`` reaches this FastAPI app, ``/`` reaches the
web server, and the browser bundle calls its own origin because ``VITE_API_URL`` is empty. A single
executable has no gateway, so this module does what the gateway did: it mounts the same router
modules at the same paths and serves the built frontend beside them, from the same origin.

Nothing here is deployed — :mod:`api.main` stays the deployed app, with its tracing, metrics and
health probes. This one is deliberately bare: the domain modules under :mod:`api.solar` are the whole
of the calculation, and the only third-party packages it needs are FastAPI, uvicorn, httpx and
pydantic, which is what makes the executable small enough to send to someone.

    python -m api.desktop --web <built Web app> [--open]

The web app is the desktop build of ``apps/web`` (``PVSCALE_DESKTOP=1``): every route is prerendered,
so a page comes off the disk instead of out of a server render.
"""

from __future__ import annotations

import argparse
import socket
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import cast

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from pydantic import BaseModel
from starlette.routing import Route

from api.routers.api.internal import consumption, location, studies, tariffs

# Every path the browser bundle calls, as the gateway and the router tree spell it. The keys are the
# router modules; the values are where the deployed tree mounts them (`internal` names no segment).
API_MOUNTS: tuple[tuple[str, object], ...] = (
    ("/api/tariffs", tariffs.router),
    ("/api/location", location.router),
    ("/api/consumption", consumption.router),
    ("/api/studies", studies.router),
)

# The readiness probe the launcher polls. It reads the tariff grid, which is a constant: it proves
# the process answers without touching the network.
READY_PATH = "/api/tariffs"

# Everything under this prefix is content-hashed by the build, so it can be cached for a year. The
# documents cannot: a page or a manifest read from a cache would outlive a new build.
HASHED_PREFIX = "assets/"
DOCUMENT_CACHE = "no-cache"
ASSET_CACHE = "public, max-age=31536000, immutable"

# The types a browser needs to be told exactly, rather than guessed: `mimetypes` reads the Windows
# registry, where `.js` is registered as plain text often enough that a module script would be
# refused. Anything else falls back to the guess.
MEDIA_TYPES = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".ico": "image/vnd.microsoft.icon",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json",
    ".map": "application/json",
    ".mjs": "text/javascript; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".txt": "text/plain; charset=utf-8",
    ".webmanifest": "application/manifest+json",
    ".webp": "image/webp",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
}


class DesktopInfo(BaseModel):
    """What this process is, for the launcher and for a page that wonders where it runs."""

    name: str = "PVScale"
    api: str = "/api"
    web: str


# The manifest route of the web app is a server route, which a prerendered build cannot serve. The
# desktop server answers it instead, from the icons the build copies beside the pages: a browser can
# then install the app in a window of its own, off a local URL. The four entries are the ones the web
# app's own manifest carries — the `maskable` pair is what a launcher crops into its own shape — and
# they come from the repository's `icons/` kit.
MANIFEST_PATH = "/manifest.webmanifest"
MANIFEST_NAME = "PVScale"
MANIFEST_BACKGROUND = "#ffffff"
MANIFEST_THEME = "#0B1D36"
ICONS = (
    (192, "icons/app-icon-192.png", "any"),
    (512, "icons/app-icon-512.png", "any"),
    (192, "icons/app-icon-maskable-192.png", "maskable"),
    (512, "icons/app-icon-maskable-512.png", "maskable"),
)


def _inside(root: Path, requested: str) -> Path | None:
    """The file `requested` names, if it exists and stays under `root`.

    A path that climbs out of the web directory with `..` is refused rather than resolved: the
    server has no reason to read anything else on the machine it runs on.
    """
    candidate = (root / requested.lstrip("/")).resolve()

    if candidate != root and root not in candidate.parents:
        return None

    if candidate.is_dir():
        candidate = candidate / "index.html"

    return candidate if candidate.is_file() else None


def create_desktop_app(web: Path) -> FastAPI:
    """The whole app on one origin: the API under `/api`, the built frontend under everything else."""
    root = web.resolve()

    if not (root / "index.html").is_file():
        raise SystemExit(
            f"Le dossier web ne contient pas de page d'accueil : {root}\n"
            "Construisez-le avec PVSCALE_DESKTOP=1 bunx nx run web:build."
        )

    app = FastAPI(
        title="PVScale",
        summary="Dimensionnement d'une installation solaire, calculé sur cette machine.",
        openapi_url="/api/openapi.json",
        docs_url=None,
        redoc_url=None,
    )

    for prefix, router in API_MOUNTS:
        app.include_router(router, prefix=prefix)  # type: ignore[arg-type]

    @app.get("/api/desktop", response_model=DesktopInfo, operation_id="desktop_info")
    async def desktop_info() -> DesktopInfo:
        """Where this instance serves from, so the page can say it is the desktop build."""
        return DesktopInfo(web=str(root))

    async def serve(request: Request) -> Response:
        """One file off the disk, the way a static server would answer it."""
        requested = cast(str, request.path_params["path"])

        if requested == "api" or requested.startswith("api/"):
            # Unknown API paths stay JSON: a caller that mistyped an endpoint must not receive a page.
            raise HTTPException(status_code=404, detail="Not Found")

        trailing = request.url.path.endswith("/")
        found = _inside(root, requested)

        if found is not None and found.name == "index.html" and not trailing:
            target = found.relative_to(root).as_posix()

            if target != "index.html":
                # A directory asked for without its slash: redirect, so relative URLs resolve.
                return RedirectResponse(url=f"{request.url.path}/", status_code=307)

        if found is not None:
            relative = found.relative_to(root).as_posix()
            headers = {"cache-control": ASSET_CACHE if relative.startswith(HASHED_PREFIX) else DOCUMENT_CACHE}
            media = MEDIA_TYPES.get(found.suffix.lower())

            return FileResponse(found, headers=headers, media_type=media)

        name = Path(requested).name

        if trailing or "." in name:
            raise HTTPException(status_code=404, detail="Not Found")

        # A client-side route the build did not prerender: the app's own not-found page renders it.
        return FileResponse(
            root / "index.html",
            headers={"cache-control": DOCUMENT_CACHE},
            media_type=MEDIA_TYPES[".html"],
        )

    if not (root / "manifest.webmanifest").is_file():

        @app.get(MANIFEST_PATH, include_in_schema=False)
        async def manifest() -> Response:
            """The web app manifest, so the browser can install this local app in its own window."""
            icons = [
                {
                    "src": f"/{path}",
                    "sizes": f"{size}x{size}",
                    "type": "image/png",
                    "purpose": purpose,
                }
                for size, path, purpose in ICONS
                if (root / path).is_file()
            ]

            return JSONResponse(
                {
                    "id": "/",
                    "name": MANIFEST_NAME,
                    "short_name": MANIFEST_NAME,
                    "start_url": "/",
                    "scope": "/",
                    "display": "standalone",
                    "background_color": MANIFEST_BACKGROUND,
                    "theme_color": MANIFEST_THEME,
                    "icons": icons,
                },
                media_type="application/manifest+json",
                headers={"cache-control": DOCUMENT_CACHE},
            )

    app.router.routes.append(Route("/{path:path}", serve, methods=["GET", "HEAD"], name="web"))

    return app


def free_port(host: str, first: int, tries: int = 20) -> int:
    """The first port at or after `first` that can be bound, so a second copy still starts.

    On POSIX the probe allows reusing a port a closed server still holds in `TIME_WAIT`, which is
    what uvicorn's own bind does; Windows' `SO_REUSEADDR` means something else — binding over a
    live server — so it is left out there.
    """
    reuse = sys.platform != "win32"

    for port in range(first, first + tries):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            if reuse:
                probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)

            try:
                probe.bind((host, port))
            except OSError:
                continue

            return port

    raise SystemExit(f"Aucun port libre entre {first} et {first + tries - 1}.")


def open_when_ready(url: str, ready: str) -> Callable[[], None]:
    """Opens the browser once the API answers, so the first page is not a connection error."""

    def wait() -> None:
        deadline = time.monotonic() + 30

        while time.monotonic() < deadline:
            try:
                with urllib.request.urlopen(ready, timeout=1) as answer:  # noqa: S310 - a local URL
                    if answer.status == 200:
                        break
            except (urllib.error.URLError, OSError):
                time.sleep(0.15)

        webbrowser.open(url)

    return wait


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m api.desktop", description=__doc__)
    parser.add_argument("--web", type=Path, required=True, help="the desktop build of apps/web")
    parser.add_argument("--host", default="127.0.0.1", help="interface to bind (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8722, help="first port to try (default: 8722)")
    parser.add_argument("--open", action="store_true", help="open the default browser")
    args = parser.parse_args(argv)

    import uvicorn

    port = free_port(args.host, args.port)
    url = f"http://{args.host}:{port}/"
    print(f"PVScale — {url}")
    print("Fermez cette fenêtre, ou appuyez sur Ctrl+C, pour arrêter.\n", flush=True)

    if args.open:
        threading.Thread(
            target=open_when_ready(url, f"http://{args.host}:{port}{READY_PATH}"), daemon=True
        ).start()

    uvicorn.run(
        create_desktop_app(args.web),
        host=args.host,
        port=port,
        log_level="warning",
        access_log=False,
    )

    return 0


if __name__ == "__main__":
    sys.exit(main())
