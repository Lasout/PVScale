"""Solar sizing domain: consumption profiles, tariffs, PVGIS production and battery simulation.

The modules here hold no FastAPI code, so they are unit-testable on their own:

* :mod:`api.solar.timeseries` — the fixed-offset year grid every other module indexes into.
* :mod:`api.solar.consumption` — an electricity export turned into one year of hourly kWh.
* :mod:`api.solar.tariffs` — the official French regulated tariffs, as data.
* :mod:`api.solar.pvgis` — the European Commission PVGIS API client.
* :mod:`api.solar.estimate` — a local clear-sky model, used when PVGIS cannot answer.
* :mod:`api.solar.simulation` — hourly dispatch, bills, sizing grid and economics.
"""
