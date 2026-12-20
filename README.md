# FIRELINE

Wildfire intelligence, simulation and decision support for local operation. This repository contains a web-first implementation with a React/TypeScript command interface and a Python/FastAPI service boundary.

## Status

Version 1 establishes the web-first FIRELINE prototype. The current local, unpushed `version-2` branch adds a complete canonical CSV/GeoJSON grid adapter into simulation, same-grid counterfactual comparisons, saved run history, API-backed synthetic resource proposals, computed local monitoring flags, A1/A2 risk results and saved-run Afterburn summaries. Synthetic outputs do not establish real-world performance. The simulation is uncalibrated, and this is not an operational dispatch or evacuation system. Both supplied requirement PDFs have been reviewed; the traceability matrix records remaining work.

## Windows setup

Prerequisites: Node.js 20+, npm, Python 3.11+, and (for persistent deployment) Docker Desktop with PostgreSQL/PostGIS.

1. Install frontend packages: `npm install`
2. Start the frontend: `npm run dev`
3. In another terminal create a virtual environment: `py -3.11 -m venv .venv`
4. Activate it: `.venv\\Scripts\\Activate.ps1`
5. Install backend requirements and editable package: `python -m pip install -r backend/requirements.txt` then `python -m pip install -e backend`
6. To read Excel, GeoTIFF, and NetCDF uploads, install optional readers: `python -m pip install -r backend/requirements-geospatial.txt`
7. Start the API: `uvicorn fireline.main:app --reload`
8. Open `http://localhost:5173`. API docs are at `http://127.0.0.1:8000/docs`.

For a non-default API host, set `VITE_API_BASE_URL` in the local Vite environment (for example `.env.local`).

To start the optional database, copy `.env.example` to `.env`, replace the local development password, then run `docker compose up -d db`.

Without the API, the web shell keeps its local SIMULATED grid demonstration available. No basemap or internet connection is needed. `docker compose up -d db` starts the optional PostGIS database.

The production build registers a service worker and caches the app shell/static assets after an online visit. Backend requests are not queued or cached; run the API for uploads, dataset-backed simulations and persistent run history.

## Current page workflows

| Page | Workflow available in the prototype |
|---|---|
| Overview / Live Command | Review the generated incident and local grid; Live Command loads the local roster. Incident/conditions are SIMULATED. |
| Fire Prediction | Run inference from an activated synthetic-label model. |
| Fire Simulation | Advance the browser demo, or select a valid registered 64×64 CSV/GeoJSON grid and run the backend simulation. |
| Forestverse | Inspect the local grid using fire, fuel, moisture and risk display layers. |
| Risk Assessment | Calculate A1 data checks and the A2 cell-risk assessment on the generated grid. |
| Resource Management | Review a generated roster, choose a requested task count and preview capability/capacity/cooldown assignments. |
| Multi-Agent Coordination | Run seven deterministic agents and review a human-approval proposal; no dispatch. |
| Scenario Comparison | Compare a baseline and barrier counterfactual on the generated grid or a registered grid. |
| Dataset Management | Upload, preview, validate, hash and version local datasets. |
| Model Training | Train synthetic-label models, inspect holdout metrics and activate a version. |
| Alerts & Monitoring | Calculate local flags from saved runs and registries; no live alerts. |
| Afterburn | Select a saved run to review its modeled footprint; observed impacts stay unavailable. |
| Reports & Analytics | Review saved backend run summaries and download full JSON snapshots. |
| System Administration | Check whether the local API responds and view configured service status. |

Each workflow has limitations recorded in `docs/limitations.md`; pages do not imply operational readiness.

## Architecture

- `frontend/`: React + TypeScript/Vite single-page application. Page state and navigation are explicit; simulation is deterministic and labelled SIMULATED.
- `backend/fireline/`: FastAPI, Pydantic schemas, deterministic synthetic grid generator, in-process event bus and versioned engine/service modules.
- `backend/fireline/data_registry.py`: local dataset adapters, validation, SHA-256 provenance and version registry.
- `backend/fireline/model_pipeline.py`: grouped cross-validation, independent synthetic incident evaluation, Joblib artifacts, activation and inference.
- `docs/`: initial design system, architecture, API contract, implementation checklist and requirement traceability.
- `data/`: generated local samples and model artifacts (gitignored).

## Version branches

The `version-1` branch is the current prototype baseline. Follow-up implementation snapshots can use `version-2`, `version-3`, and so on. Keep `main` reserved for the final reviewed release.

## Safety and data status

The 64x64 demonstration uses 100 m cells and 10 minute time steps. Its spread rule is a transparent illustrative heuristic, not a calibrated Rothermel model or a trained predictor. Missing data is reported as UNAVAILABLE; generated values are SIMULATED. No real-world dispatch or autonomous evacuation decisions are made.

Run backend checks with `python -m pytest`. Frontend checks use `npm test` and `npm run build`.

See `docs/limitations.md` for known gaps, `docs/traceability.md` for requirement status, and `docs/test-report.md` for current checks.
