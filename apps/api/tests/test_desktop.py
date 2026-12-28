"""The desktop server: the same API paths as the deployed app, plus the built pages beside them.

The executable runs this app in place of the gateway, so what it answers decides what a user of the
portable build sees: the tariff grid and the study on the paths the browser bundle calls, a
prerendered page for a URL it asks for, and JSON — never a page — for an API path that does not
exist.
"""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api import desktop

PAGES = {
    "index.html": "<!doctype html><title>PVScale</title>accueil",
    "methode/index.html": "<!doctype html><title>Méthode</title>methode",
    "assets/index-abc123.js": "console.log('pvscale');",
    "icons/app-icon-192.png": "png192",
    "icons/app-icon-512.png": "png512",
    "icons/app-icon-maskable-192.png": "png192m",
    "icons/app-icon-maskable-512.png": "png512m",
}


@pytest.fixture
def web(tmp_path: Path) -> Path:
    """A build of the web app, in the shape the prerenderer leaves it in."""
    for name, content in PAGES.items():
        target = tmp_path / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")

    return tmp_path


@pytest.fixture
def client(web: Path) -> TestClient:
    return TestClient(desktop.create_desktop_app(web))


def test_a_page_comes_off_the_disk(client: TestClient) -> None:
    res = client.get("/")

    assert res.status_code == 200
    assert "accueil" in res.text
    # A document is read again on each load: a rebuilt build must never be served from a cache.
    assert res.headers["cache-control"] == desktop.DOCUMENT_CACHE


def test_a_prerendered_directory_redirects_to_its_slash(client: TestClient) -> None:
    """`/methode` and `/methode/` are one page; the slash is what makes its relative URLs resolve."""
    res = client.get("/methode", follow_redirects=False)

    assert res.status_code == 307
    assert res.headers["location"] == "/methode/"

    served = client.get("/methode/")

    assert served.status_code == 200
    assert "methode" in served.text


def test_a_hashed_asset_is_cached_for_a_year(client: TestClient) -> None:
    res = client.get("/assets/index-abc123.js")

    assert res.status_code == 200
    assert res.headers["cache-control"] == desktop.ASSET_CACHE
    # Spelled out rather than guessed: on Windows `mimetypes` reads the registry, where `.js` is
    # registered as plain text often enough that the browser would refuse the module script.
    assert res.headers["content-type"].startswith("text/javascript")
    assert res.text.startswith("console.log")


def test_the_same_api_paths_as_the_deployed_app_answer(client: TestClient) -> None:
    """The browser bundle calls its own origin, so these paths must be exactly the deployed ones."""
    tariffs = client.get("/api/tariffs")

    assert tariffs.status_code == 200
    assert tariffs.json()["effective_date"] == "2026-08-01"

    # A GET on the study route matches no method there, so what answers is the fallback: JSON, never
    # a page. The POSTs reach the real routes and reject an empty body with the domain's 422.
    assert client.get("/api/studies").status_code in (404, 405)
    assert client.post("/api/studies", json={}).status_code == 422
    assert client.post("/api/studies/preview", json={}).status_code == 422
    assert client.get("/api/location/search").status_code == 422
    assert client.get("/api/consumption/analyse").status_code in (404, 405)


def test_an_unknown_api_path_is_json_not_a_page(client: TestClient) -> None:
    res = client.get("/api/nowhere")

    assert res.status_code == 404
    assert res.headers["content-type"].startswith("application/json")


def test_the_openapi_document_is_served_for_the_desktop_too(client: TestClient) -> None:
    spec = client.get("/api/openapi.json")

    assert spec.status_code == 200
    assert "/api/studies" in spec.json()["paths"]


def test_a_client_side_route_falls_back_to_the_home_page(client: TestClient) -> None:
    """A URL the prerenderer did not write is the app's own not-found page, not a server error."""
    res = client.get("/inconnu")

    assert res.status_code == 200
    assert "accueil" in res.text


def test_a_missing_file_is_a_404(client: TestClient) -> None:
    assert client.get("/assets/absent.js").status_code == 404
    assert client.get("/inconnu/absent.png").status_code == 404


def test_a_path_cannot_climb_out_of_the_web_directory(client: TestClient, tmp_path: Path) -> None:
    secret = tmp_path.parent / "secret.txt"
    secret.write_text("hors du dossier web", encoding="utf-8")

    res = client.get("/../secret.txt")

    assert "hors du dossier web" not in res.text


def test_the_manifest_is_the_desktop_one(client: TestClient) -> None:
    """The web app's manifest is a server route, so the desktop server answers it instead."""
    res = client.get(desktop.MANIFEST_PATH)

    assert res.status_code == 200
    manifest = res.json()

    assert manifest["start_url"] == "/"
    assert manifest["display"] == "standalone"
    assert [(icon["sizes"], icon["purpose"]) for icon in manifest["icons"]] == [
        ("192x192", "any"),
        ("512x512", "any"),
        ("192x192", "maskable"),
        ("512x512", "maskable"),
    ]


def test_a_build_without_pages_is_refused(tmp_path: Path) -> None:
    """A launcher pointed at the wrong directory says so, instead of serving 404s."""
    with pytest.raises(SystemExit, match="page d'accueil"):
        desktop.create_desktop_app(tmp_path)


def test_the_first_free_port_is_taken() -> None:
    """A second copy of the app, or another program on 8722, must not stop it from starting."""
    import socket

    host = "127.0.0.1"

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as busy:
        busy.bind((host, 0))
        busy.listen(1)
        taken = busy.getsockname()[1]

        assert desktop.free_port(host, taken) > taken
