# FIRELINE Existing Feature Audit (`version-4`, commit `c4c1412`)

## Repository & Git State
- **Checked-out branch:** `version-4` (HEAD: `c4c1412 Update README for version-4 and GitHub Pages deployment`)
- **Remote tracking:** `origin/version-4` (up to date). Other branches preserved untouched: `main`, `version-1`, `version-2`, `version-3`.
- **Backup checkpoint note:** Inside the tool sandbox, `.git/refs/` is read-only, so creating a git branch/tag ref returned `Permission denied`. Commit `c4c1412` remains untouched as the exact baseline; the user may create `git tag backup/version-4-checkpoint c4c1412` locally outside the sandbox if desired. No commits, merges, or pushes have been made to `main`.
- **Untracked official inputs present:**
  - `FIRELINE_Software_Requirements_and_Technical_Architecture_FINAL.pdf` (21 pages)
  - `PS1_1.pdf` (2 pages)
  - `PS1_THE_BLACKOUT_Participant_Release.pdf` (1 page)
  - `PS1_THE_BLACKOUT_Wind_Shift_Datasets/` (10 CSV files)

## Backend Audit (`backend/`)
| File | What Actually Exists | Gaps / Defects Identified |
|---|---|---|
| `backend/app/main.py` (278 lines) | FastAPI app with CORS, WebSocket `/ws/events`, `/api/health`, `/api/incidents`, `/api/events`, `/api/simulation/run`, `/api/agents/run`, `/api/plans/decisions`, `/api/alerts/{id}/ack`, `/api/datasets`, `/api/datasets/upload`. | Uses deprecated `@app.on_event("startup")`; no routes for processed datasets, ML prediction, Blackout reconstruction, assessments A1–A7, engines, optimisation, scenario comparison, model registry, Adaption AI, or idempotent sync. |
| `backend/app/db.py` (312 lines) | SQLite schema (`incidents`, `alerts`, `plan_decisions`, `datasets`, `events`) seeded with 3 synthetic demo incidents. | Missing tables for `model_versions`, `sync_jobs`, `agent_events`, `response_tasks`, `adaption_jobs`, `simulation_runs`. |
| `backend/app/simulation.py` (126 lines) | Deterministic 64×64 cellular automaton (100 m cell, 10-min step) using wind alignment, moisture, suppression chance. | **Defect:** completely ignores elevation, slope, fuel density/type, aspect, water bodies, road firebreaks, and real `terrain.csv` / `weather.csv` / `resources.csv`. Cannot run baseline vs optimised comparison. |
| `backend/app/agents.py` (60 lines) | Static 4 safety rules + 3 `if`-statements returning conflict dicts. | **Incomplete:** does not implement the 7 specialised agents, typed finding schemas, event envelopes, conflict resolution, or plan generation. |
| `backend/requirements.txt` (4 lines) | Only `fastapi`, `uvicorn`, `pydantic`, `python-multipart`. | Missing `numpy`, `pandas`, `scipy`, `scikit-learn`, `joblib`, `httpx`, `python-dotenv`, `pytest`, and optional `adaption` SDK. |

## Frontend Audit (`frontend/`)
- **Build stack:** React 18, TypeScript 5.7, Vite 6, Tailwind CSS 3, Leaflet 1.9, Recharts 2.15, Lucide, Framer Motion.
- **Navigation / Pages (15 existing):**
  1. `CommandCenter.tsx` — Executive overview with KPIs, Leaflet map, incident overview, alerts, agents, log, Help modal. *(Uses synthetic seed data only.)*
  2. `Forestverse.tsx` — Interactive 64×64 canvas digital twin with 12 layers. *(Uses procedural noise landscape rather than real `terrain.csv`.)*
  3. `Flamecast.tsx` — +10m to +60m spread forecast view. *(Pure rule heuristic, explicitly labelled "not a trained ML model".)*
  4. `FireSimulation.tsx` — Interactive 64×64 sim controls. *(Procedural landscape; does not dispatch real `resources.csv` units.)*
  5. `PriorityIQ.tsx` — Filterable/sortable asset matrix. *(Hardcoded `SEED_ASSETS`.)*
  6. `BlazeNav.tsx` — Leaflet route map. *(Hardcoded `SEED_ROUTES`, no pathfinding graph.)*
  7. `AquaGuard.tsx` — Reservoir bars & 20% floor monitor. *(Hardcoded `SEED_WATER_SOURCES`.)*
  8. `SafeWay.tsx` — Advisory evacuation windows. *(Hardcoded settlements, no live arrival integration.)*
  9. `AlertX.tsx` — Filterable alerts with Ack & Radio Confirm. *(Works locally + backend sync when online.)*
  10. `AgentControl.tsx` — 7 agents UI backed by client-side `engine/agents.ts`. *(Not connected to backend orchestrator or real assessments.)*
  11. `ResponsePlanCentre.tsx` — Role-gated Approve/Modify/Reject with audit history. *(Working local/API governance flow.)*
  12. `ScenarioAnalysis.tsx` — Baseline vs Optimised comparison. *(Defect: `baseTravel=14.2`, `baseResources=2`, `optResources=6`, and water formula are hardcoded rather than computed from real unit dispatch.)*
  13. `Afterburn.tsx` — Post-fire burn scar & vegetation breakdown. *(Connected to sim state; synthetic asset buffer.)*
  14. `DataManagement.tsx` — CSV/JSON upload with basic missing/dup check. *(Does not show processed official datasets or A1 data-quality report.)*
  15. `SystemSettings.tsx` — Offline mode toggle, basemap toggle, API URL, role switcher, 7-state sync legend. *(Working.)*
- **Missing UI Modules Required by Prompt / Spec:**
  - **Firewall** (candidate fuel breaks / defensible spaces tested in FireTwin)
  - **AirWatch** (smoke/air-quality status — explicitly marking unavailable live feeds)
  - **ResQ AI** (resource demand & shortfall from real optimiser)
  - **Why AI** (decision explanation, provenance, uncertainty, constraints)
  - **Adaption AI / Model Training** (connection status, eligible text datasets, Adaptive Data, AutoScientist experiments, evaluation, model registry, approval/deployment)
  - **The Blackout / Partial Observability** (checkpoint state reconstruction, sensor conflict audit, CAL01 validation, BLIND01/BLIND02 forecasts)

## Environment Audit
- **Node.js:** `v24.19.0`, **npm:** `11.17.0`
- **Python (recommended):** `C:\Users\abish\AppData\Local\Programs\Python\Python311\python.exe` (Python 3.11.4) with `fastapi 0.115.6`, `uvicorn 0.34.0`, `pydantic 2.10.4`, `numpy 2.3.4`, `pandas 2.3.3`, `scipy 1.17.1`, `scikit-learn 1.9.0`, `joblib 1.5.3`, `httpx 0.28.1`, `python-dotenv 1.0.1`, `pytest 9.2.0` pre-installed.
- **Note:** Default `python` on PATH resolves to the Windows Store stub, and `E:\C drive\msys64\ucrt64\bin\python.exe` lacks pip. Always invoke Python 3.11 explicitly or via the venv documented in `README.md`.
- **Network / Secrets:** No `ADAPTION_API_KEY` environment variable is configured and `adaption` SDK is not yet installed in Python 3.11. The sandbox restricts outbound network access.
