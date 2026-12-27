"""The solar study's HTTP surface: what each route answers, and how it fails.

Nothing here reaches the network. The study is exercised by making `api.solar.pvgis.fetch_series`
raise `PvgisUnavailable`: `study._production` then answers from the local clear-sky model, which is
the path a real PVGIS outage takes, and the route under test is the same one either way. The
geocoder is patched the same way, so the location routes are tested without calling the French
address base.

`build_app(serves=...)` mounts only the subtrees these tests call, so the app they build starts in
milliseconds; the paths are the full tree paths, `/api` included.
"""

from typing import Any, NoReturn

import pytest
from api.solar import geo, pvgis, tariffs
from api.solar import study as study_module
from api.solar.models import LocationHit
from api.solar.pvgis import PvgisUnavailable
from conftest import build_app
from fastapi import FastAPI
from fastapi.testclient import TestClient

SERVES = ("/api/tariffs", "/api/location", "/api/consumption", "/api/studies")

# A two-day Enedis-like export: semicolon-separated, an ISO timestamp per row, hourly average power
# in watts. Two days are enough for the parser to find the clock column and the unit; the year is
# then filled from those calendar buckets, which is the behaviour the warnings report.
ENERGY_CSV = (
    "Horodate;Valeur (W)\n"
    "2025-01-06T00:00:00;360\n"
    "2025-01-06T01:00:00;320\n"
    "2025-01-06T02:00:00;300\n"
    "2025-01-06T03:00:00;295\n"
    "2025-01-06T04:00:00;310\n"
    "2025-01-06T05:00:00;370\n"
    "2025-01-06T06:00:00;520\n"
    "2025-01-06T07:00:00;780\n"
    "2025-01-06T08:00:00;640\n"
    "2025-01-06T09:00:00;480\n"
    "2025-01-06T10:00:00;430\n"
    "2025-01-06T11:00:00;410\n"
    "2025-01-06T12:00:00;450\n"
    "2025-01-06T13:00:00;420\n"
    "2025-01-06T14:00:00;400\n"
    "2025-01-06T15:00:00;415\n"
    "2025-01-06T16:00:00;460\n"
    "2025-01-06T17:00:00;700\n"
    "2025-01-06T18:00:00;1150\n"
    "2025-01-06T19:00:00;1280\n"
    "2025-01-06T20:00:00;1090\n"
    "2025-01-06T21:00:00;810\n"
    "2025-01-06T22:00:00;560\n"
    "2025-01-06T23:00:00;430\n"
    "2025-01-07T00:00:00;380\n"
    "2025-01-07T01:00:00;330\n"
    "2025-01-07T02:00:00;305\n"
    "2025-01-07T03:00:00;300\n"
    "2025-01-07T04:00:00;315\n"
    "2025-01-07T05:00:00;395\n"
)

LYON = {"latitude": 45.764, "longitude": 4.8357, "label": "Lyon"}

# One 6 kWc roof, a 9 kVA Heures Creuses meter and a profile rather than an upload, which is the
# shape the form sends when the user has no export to hand. The sizing grid is pinned to that single
# size so the answer is one scenario per battery option and the test stays deterministic.
STUDY_REQUEST: dict[str, Any] = {
    "location": LYON,
    "roof": {"tilt_deg": 30.0, "azimuth_deg": 0.0, "inverter_kw": 6.0},
    "consumption": {
        "mode": "profile",
        "annual_kwh": 4500.0,
        "profile": {"occupants": 4, "work_from_home": True},
    },
    "tariff": {"option": "hphc", "kva": 9, "hc_preset": "nuit_23_07"},
    "sizing": {"kwc_min": 6.0, "kwc_max": 6.0, "kwc_step": 1.0, "battery_options": [0.0, 5.0]},
}


@pytest.fixture(scope="module")
def app() -> FastAPI:
    return build_app(routers="api.routers", serves=SERVES)


@pytest.fixture(scope="module")
def client(app: FastAPI) -> TestClient:
    return TestClient(app)


def pvgis_is_down(monkeypatch: pytest.MonkeyPatch) -> None:
    """Make the PVGIS client fail the way an outage or a blocked egress fails."""

    async def unavailable(**_: Any) -> NoReturn:
        raise PvgisUnavailable("PVGIS est injoignable depuis ce serveur.", detail="test: no network")

    monkeypatch.setattr(pvgis, "fetch_series", unavailable)


def test_a_profile_study_answers_from_the_local_model_when_pvgis_is_down(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    pvgis_is_down(monkeypatch)

    res = client.post("/api/studies", json=STUDY_REQUEST)

    assert res.status_code == 200, res.text
    body = res.json()
    assert body["source"]["provider"] == "estimation"
    assert body["source"]["degraded"] is True
    assert body["source"]["reason"] == "PVGIS est injoignable depuis ce serveur."
    assert body["source"]["year"] == pvgis.DEFAULT_YEAR
    assert body["consumption"]["source"] == "profile"
    assert body["consumption"]["annual_kwh"] == pytest.approx(4500.0, abs=1.0)
    assert body["tariff"]["option"] == "hphc"
    assert body["tariff"]["kva"] == 9
    assert body["tariff"]["subscription_eur_per_year"] == tariffs.subscription_eur_per_year("hphc", 9)
    # The grid is the one requested: one 6 kWc size, one scenario per battery option.
    assert {scenario["kwc"] for scenario in body["scenarios"]} == {6.0}
    assert {scenario["battery_kwh"] for scenario in body["scenarios"]} == {0.0, 5.0}
    assert body["recommended"]["kwc"] == 6.0
    assert body["recommended"]["production_kwh"] > 0.0
    assert body["recommended"]["coverage_rate"] <= 1.0
    assert len(body["battery"]["rows"]) == 2
    assert len(body["monthly"]) == 12
    assert len(body["typical_days"]) == 12
    assert body["monthly"][6]["production"] > body["monthly"][0]["production"]  # July over January
    assert body["settings"]["horizon_years"] == 25


def test_the_preview_answers_per_kilowatt_peak(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    pvgis_is_down(monkeypatch)

    res = client.post("/api/studies/preview", json={"location": LYON, "roof": {"tilt_deg": 35.0}})

    assert res.status_code == 200, res.text
    preview = res.json()
    assert preview["source"]["provider"] == "estimation"
    assert len(preview["monthly_kwh_per_kwp"]) == 12
    assert preview["annual_kwh_per_kwp"] == pytest.approx(sum(preview["monthly_kwh_per_kwp"]), rel=0.01)
    assert preview["best_month_kwh_per_kwp"] == max(preview["monthly_kwh_per_kwp"])
    assert preview["worst_month_kwh_per_kwp"] == min(preview["monthly_kwh_per_kwp"])


def test_the_csv_analyse_answers_what_the_parser_read(client: TestClient) -> None:
    res = client.post("/api/consumption/analyse", json={"csv_text": ENERGY_CSV, "location": LYON})

    assert res.status_code == 200, res.text
    consumption = res.json()["consumption"]
    assert consumption["source"] == "csv"
    assert consumption["detected_unit"] == "w"
    assert consumption["step_minutes"] == 60
    assert consumption["days_covered"] == 2
    assert consumption["period_start"].startswith("2025-01-06")
    assert consumption["period_end"].startswith("2025-01-07")
    # Two days of readings are repeated over the year, and the answer says so.
    assert consumption["annual_kwh"] > 0.0
    assert any("répété" in warning for warning in consumption["warnings"])
    assert len(consumption["monthly_kwh"]) == 12
    assert len(consumption["daily_kwh"]) == 24


def test_an_unreadable_export_is_a_422_carrying_the_parser_message(client: TestClient) -> None:
    json = {"csv_text": "Horodate;Valeur (W)\npas une date;beaucoup\n", "location": LYON}

    res = client.post("/api/consumption/analyse", json=json)

    assert res.status_code == 422
    assert res.json()["detail"].startswith("Moins de trois valeurs exploitables")


def test_the_tariff_route_serves_the_grid_in_force(client: TestClient) -> None:
    res = client.get("/api/tariffs")

    assert res.status_code == 200
    assert res.json() == tariffs.catalog()
    assert {option["id"] for option in res.json()["options"]} == {"base", "hphc", "tempo"}


def test_an_impossible_kva_is_rejected_before_the_study_runs(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """42 kVA is above any French residential subscription: the request model refuses it."""
    pvgis_is_down(monkeypatch)  # not reached; patched so the test would still be offline if it were

    res = client.post("/api/studies", json={**STUDY_REQUEST, "tariff": {"option": "hphc", "kva": 42}})

    assert res.status_code == 422
    assert res.json()["detail"][0]["loc"][-1] == "kva"


def test_a_domain_refusal_is_a_422_and_an_unabsorbed_pvgis_failure_a_503(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The two error shapes these routes add, tested where they cannot be reached otherwise.

    `study.run` answers from the local model when PVGIS fails and steps an out-of-grid kVA down to
    the closest one the option sells, so neither branch fires from a well-formed request: the routes
    map what escapes `study`, and this is what an escape looks like.
    """

    async def refuses(_: Any) -> NoReturn:
        raise tariffs.TariffError("L'option Base n'existe pas en 36 kVA.")

    monkeypatch.setattr(study_module, "run", refuses)
    refused = client.post("/api/studies", json=STUDY_REQUEST)
    assert refused.status_code == 422
    assert refused.json()["detail"] == "L'option Base n'existe pas en 36 kVA."

    async def gives_up(_: Any) -> NoReturn:
        raise PvgisUnavailable("PVGIS limite le débit (30 requêtes/s) : réessayez dans un instant.")

    monkeypatch.setattr(study_module, "run", gives_up)
    unavailable = client.post("/api/studies", json=STUDY_REQUEST)
    assert unavailable.status_code == 503
    assert unavailable.json()["detail"] == "PVGIS limite le débit (30 requêtes/s) : réessayez dans un instant."


def test_the_location_routes_relay_the_geocoder(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, Any] = {}

    async def search(query: str, *, limit: int = 5) -> list[LocationHit]:
        seen["search"] = (query, limit)
        return [
            LocationHit(label="Lyon", city="Lyon", postcode="69001", latitude=45.764, longitude=4.8357, source="test")
        ]

    async def reverse(latitude: float, longitude: float) -> LocationHit | None:
        seen["reverse"] = (latitude, longitude)
        return None if latitude < 0 else LocationHit(label="Lyon", latitude=latitude, longitude=longitude, source="test")

    monkeypatch.setattr(geo, "search", search)
    monkeypatch.setattr(geo, "reverse", reverse)

    found = client.get("/api/location/search", params={"q": "Lyon", "limit": 3})
    assert found.status_code == 200
    assert seen["search"] == ("Lyon", 3)
    assert found.json()["results"][0]["postcode"] == "69001"

    located = client.get("/api/location/reverse", params={"lat": 45.764, "lon": 4.8357})
    assert located.status_code == 200
    assert seen["reverse"] == (45.764, 4.8357)
    assert located.json()["source"] == "test"

    unknown = client.get("/api/location/reverse", params={"lat": -33.9, "lon": 18.4})
    assert unknown.status_code == 404
    assert unknown.json()["detail"].startswith("Aucune adresse")


@pytest.mark.parametrize(
    ("method", "path", "operation_id"),
    [
        pytest.param("get", "/api/tariffs", "tariffs", id="tariffs"),
        pytest.param("get", "/api/location/search", "location_search", id="location_search"),
        pytest.param("get", "/api/location/reverse", "location_reverse", id="location_reverse"),
        pytest.param("post", "/api/consumption/analyse", "consumption_analyse", id="consumption_analyse"),
        pytest.param("post", "/api/studies", "study_run", id="study_run"),
        pytest.param("post", "/api/studies/preview", "study_preview", id="study_preview"),
    ],
)
def test_each_route_is_a_named_and_described_studio_tool(
    app: FastAPI, method: str, path: str, operation_id: str
) -> None:
    """A Studio connector turns each operation into an MCP tool: no id, no tool; no description, a
    tool its model cannot choose."""
    operations = app.openapi()["paths"][path]
    operation = operations[method]

    assert operation["operationId"] == operation_id
    assert operation["summary"]
    assert operation["description"].strip()
    assert operation["tags"]


def test_the_solar_tree_serves_exactly_the_paths_this_feature_owns(app: FastAPI) -> None:
    paths = list(app.openapi()["paths"])

    assert sorted(paths) == sorted(
        [
            "/api/tariffs",
            "/api/location/search",
            "/api/location/reverse",
            "/api/consumption/analyse",
            "/api/studies",
            "/api/studies/preview",
        ]
    )
