# FIRELINE — AI-Powered Wildfire Intelligence & Command System

**PREDICT. PREVENT. ADAPT. CONTAIN.**

> **Branch:** `main` (final release promoted from `version-5`) — Mission 01 + The Blackout + Live Adaption Labs + Offline–Online Hybrid Architecture  
> **Live Demo:** https://abishek0109.github.io/FIRELINE-Wildfire-Intelligence-System/  
> Built for **Ooty Hacks 2026 — Mission 01: The FIRELINE & Bonus Mission: The Blackout**.

FIRELINE is an offline-capable, local-first wildfire intelligence, simulation, and human-in-the-loop decision-support command platform. It **never** autonomously dispatches physical firefighting teams, issues evacuation orders, or disguises simulated data as live satellite feeds.

---

## What's New in `version-5` (Mission 01 + The Blackout + Live Adaption Labs Integration)

- **Reproducible 64×64 Data Pipeline** ([backend/app/data_pipeline.py](backend/app/data_pipeline.py)): Processes the official immutable `PS1_THE_BLACKOUT_Wind_Shift_Datasets/` bundle — removes **1,770 exact duplicates**, aligns all **4,096 cells** (`C0000`–`C4095`), converts mixed units (`ft→m`, `km/h→m/s`, `pct→fraction`), quarantines **5,012 invalid thermal packets**, and writes SHA-256 provenance reports to `data/processed/data_quality_report.json`.
- **Trained Local Predictive ML** ([backend/app/ml/train_models.py](backend/app/ml/train_models.py)): Scenario-grouped validation (train `0–79`, val `80–99`, holdout test `100–119`, 5-fold `GroupKFold`). Selected `logistic_regression_calibrated` (**CV ROC-AUC `0.8327`, holdout ROC-AUC `0.8240`, PR-AUC `0.5400`, Brier `0.1122`**).
- **The Blackout — Partial Observability** ([backend/app/blackout.py](backend/app/blackout.py)): Strict causal assimilation (`available_step <= cutoff_step`) combining a physics-ML prior with Bayesian thermal updates. **`CAL01` `affected_now` ROC-AUC `0.9277`, PR-AUC `0.8223`, F1 `0.7885`, IoU `0.6579`, Brier `0.09756`**; `burning_now` ROC-AUC **`0.8448`**; exports 10 blind checkpoint forecast CSVs under `data/processed/blackout/`.
- **Real Resource Optimisation & Controlled Comparison** ([backend/app/optimisation.py](backend/app/optimisation.py)): Uses `core_reference/resources.csv` (`U1–U6`) with **terrain-weighted Dijkstra routing** and **SciPy Hungarian assignment** (zero double-booking, zero hardcoded metrics). Baseline vs Optimised (120 min, seed `42`, identical initial conditions): **`116.0 → 31.0 ha` burned (`-73.3%`, `85.0 ha` saved)**, **`23.97 km` routed travel**, perimeter `11.8 → 5.6 km`.
- **7 Assessments (A1–A7), 5 Engines & 7 Structured Agents** (`assessments.py`, `engines.py`, `agents.py`) with deterministic safety guardrails (`RULE-SAFE-01..04`), event envelopes, conflict escalation, and role-gated human approval.
- **Live Adaption Labs Integration** (`adaption v0.21.0`, `https://api.prod.adaptionlabs.ai`, **Adaption AI** view):
  - Verified live connection (`CONNECTED`), strict compatibility guard blocking raw numerical/geospatial CSVs, traceable seed dataset (`data/adaption/fireline_decision_support.jsonl`, 12 rows).
  - **Live Adaptive Data `adapt` succeeded:** source `ebb5402c-9751-4ee7-8d38-0a7287e6ca7c` → adapted dataset **`b9283f9a-9762-4a2c-a9a9-c72427c6b637`** (`12/12` rows, **`status: succeeded`**, quality score **`7.0 → 7.8` (+11.4%)**, completion quality gain **`+13.2%`**, exported locally to `data/adaption/exports/b9283f9a-9762-4a2c-a9a9-c72427c6b637_adapted.bin`).
  - **AutoScientist `recommend-hyperparams` verified** (`google/gemma-3-4b-pt`, LoRA `r=16`, `lr=5e-5`). Fine-tuning launch requires ≥ 1,000 rows per platform policy (current effective size: 12).
  - Central SQLite Model Registry (`LOCAL` + `ADAPTION`) with explicit human approval gate & offline degraded queue. *(Credentials stored only in gitignored `.env` — never committed.)*
- **Offline–Online Hybrid Architecture & Field Sync Hub** ([backend/app/hybrid.py](backend/app/hybrid.py), [HybridSyncHub.tsx](frontend/src/pages/HybridSyncHub.tsx)):
  - **Offline-first field storage (`IndexedDB`):** `fireline_hybrid_db` persists field incidents, SHA-256–hashed photos/evidence, unit/equipment status updates, sync queue, conflicts, cached ICS/LCES emergency protocols, cached 64×64 risk maps, offline AI predictions, device identity, and audit logs across reloads and restarts.
  - **Subpath-safe PWA & Service Worker** (`manifest.json`, `sw.js`): Caches the app shell, hashed bundles, and bounded optional online map tiles under both `/` and `/FIRELINE-Wildfire-Intelligence-System/`.
  - **Real connectivity & reliable sync engine** (`syncEngine.ts`, `HybridContext.tsx`): Monitors `navigator.onLine`, `online`/`offline` events, and `/api/health` RTT latency (`ONLINE` / `DEGRADED` / `OFFLINE`). Queues changes locally, recovers interrupted `SYNCING` items on restart, pushes idempotent chunks of 5 via `POST /api/sync/batch` (`clientUuid` deduplication), retries failures with exponential backoff, and flags version conflicts (`baseVersion` vs server version) for explicit **Keep Server / Accept Client / Merge** resolution.
  - **Hybrid ML Parity (`OFFLINE_LOCAL_ML` ↔ `ONLINE_BACKEND_ML`):** Exported read-only weights from `spread_transition_model.joblib` into `frontend/src/data/localSpreadModel.json` (`0.00e+00` numerical error vs scikit-learn) so calibrated spread-risk predictions run genuinely offline in the browser as well as on the FastAPI backend.
  - **Cached Offline Intelligence Snapshots:** Verified read-only snapshots (`cachedBlackoutSummary.json`, `cachedWhyAiSnapshot.json`) allow **The Blackout** and **Why AI** to display real benchmark metrics, 15 checkpoints, feature importance, 5 Engines, and 7 Assessments even offline or on static GitHub Pages (`AirWatch` honestly stays `UNAVAILABLE` with no fabricated PM2.5/AQI).
  - **Control-room integration & security:** CSPRNG device tokens (`fld_*`) and 24h bearer session tokens (`fls_*`) stored as SHA-256 hashes in SQLite (WAL mode), multi-device registry (`/api/devices`), live `/ws/events` broadcasts, field-reported incidents rendered directly on the `CommandCenter` tactical map, and honest device GPS capture (`navigator.geolocation` with explicit `MANUAL_GRID` / `UNAVAILABLE` states).
- **Real 64×64 Terrain Wired into Frontend + 7 New Views:** `landscape.ts` loads `processedTerrain.json`, `ScenarioAnalysis.tsx` connects live to `POST /api/scenarios/compare`, plus **Field Sync Hub**, **Adaption AI**, **The Blackout**, **Firewall**, **AirWatch**, **ResQ AI**, and **Why AI** (22 total views).
- **Complete Technical Docs & Official Inputs Included:** 18 documents in `docs/`, official challenge PDFs (`PS1_1.pdf`, `PS1_THE_BLACKOUT_Participant_Release.pdf`, architecture spec), and immutable raw benchmark bundle (`PS1_THE_BLACKOUT_Wind_Shift_Datasets/`).
- **Automated Verification:** `pytest` (**21/21 passing** across `test_fireline.py` and `test_hybrid_sync.py`) and `tsc -b && vite build` (**clean build**, 0 TypeScript errors).

- **Forest-Pine & Ivory Design System**: Deep evergreen pine collapsible sidebar (`#102B24`), recessed Active Incident switcher card, clean white breadcrumb header (`FIRELINE > Overview`), pastel-accented KPI cards, warm off-white canvas (`#F6F8F6`), hairline-bordered cards, and solid forest-emerald primary CTAs (`#1F6B4E`).
- **Offline-Safe Light Cartographic GIS**: Leaflet tactical vector map styled for crisp readability in the light workspace, with optional online light basemap toggle in System Settings.
- **Interactive Help & Keyboard Support**: Command Center Help modal rendered above Leaflet panes with `Escape`-key dismissal.
- **Zero-Error Offline First Startup**: Defaults to standalone local mode (`offlineModeForced: true`) so the frontend runs smoothly with zero console/CORS errors when the FastAPI backend is not started, while keeping one-click API linking inside System Settings.
- **Spacious Responsive Grids**: Refined 3×2 KPI layouts on Fire Simulation and Scenario Analysis, non-wrapping badges, and crisp chart gridlines/tooltips across every Recharts visualization.
- **Branch-Scoped GitHub Pages Deployment**: Includes [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml) to automatically build and publish the standalone frontend from `version-5` (synced identically to `main` for final release) with subpath-safe asset, manifest, and Service Worker URLs.

---

## Architecture

```text
FIRELINE/
├── .github/
│   └── workflows/
│       └── deploy-pages.yml    # GitHub Pages CI/CD (version-4 branch only)
├── frontend/                   # React 18 + TypeScript + Vite + Tailwind CSS
│   ├── src/
│   │   ├── components/
│   │   │   ├── layout/         # AppShell (collapsible pine sidebar + breadcrumb header)
│   │   │   ├── map/            # TacticalMap (Leaflet) & GridCanvas64 (HTML5 Canvas)
│   │   │   └── ui/             # MetricCard, Panel, PageHeader, Badges, ActionButton
│   │   ├── data/               # Synthetic Nilgiris/Ooty demonstration seed data
│   │   ├── engine/             # 64×64 landscape, cellular-automata sim, scenarios & 7 agents
│   │   ├── pages/              # All 15 operational views
│   │   ├── services/           # FastAPI REST client with graceful offline fallback
│   │   ├── store/              # Unified FirelineContext with localStorage persistence
│   │   └── types/              # Strict TypeScript domain models
│   ├── package.json
│   └── vite.config.ts
├── backend/                    # Python FastAPI + SQLite + WebSocket
│   ├── app/
│   │   ├── main.py             # REST API & /ws/events WebSocket endpoint
│   │   ├── db.py               # SQLite schema & audit/event persistence
│   │   ├── simulation.py       # Deterministic 64×64 cellular-automata API mirror
│   │   └── agents.py           # Structured multi-agent safety & conflict evaluator
│   ├── requirements.txt
│   └── run.py
└── LICENSE                     # MIT License
```

### Tech Stack
- **Frontend**: React 18, TypeScript, Vite 6, Tailwind CSS 3, Leaflet, Recharts, Lucide React, Framer Motion
- **Backend**: Python FastAPI, Uvicorn (with WebSockets), Pydantic, SQLite

---

## Quick Start

### 1. Frontend (Works Offline Standalone)

```bash
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`).

Production build check:

```bash
cd frontend
npm run build
```

### 2. Backend (Optional — FastAPI + SQLite + WebSocket)

```bash
# macOS / Linux
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python run.py
```

```powershell
# Windows (PowerShell)
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python run.py
```

The API runs on `http://127.0.0.1:8000` (interactive docs at `http://127.0.0.1:8000/docs`).  
To connect the frontend to the running backend, open **System Settings** and turn off **Force Offline Mode**.

#### Quick Verification & Pipeline Commands (Windows PowerShell)

```powershell
# 1. Run reproducible 64x64 data pipeline (keeps raw CSVs immutable)
python -m backend.app.data_pipeline

# 2. Train & validate local ML spread models (scenario-grouped CV)
python -m backend.app.ml.train_models

# 3. Run The Blackout causal reconstruction & BLIND01/BLIND02 exports
python -m backend.app.blackout

# 4. Run full automated backend & hybrid sync test suites (21 tests)
python -m pytest -v backend/tests/test_fireline.py backend/tests/test_hybrid_sync.py

# 5. Start backend API (interactive docs: http://127.0.0.1:8000/docs)
cd backend; python run.py

# 6. Build & run frontend (works offline standalone or linked to backend)
cd frontend; npm run build; npm run dev
```

*(Note: If `python` resolves to the Windows Store stub, use your Python 3.11 interpreter explicitly or activate `backend/.venv`.)*

#### Available API & WebSocket Endpoints
See [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) for the full endpoint catalogue covering:
- Core: `/api/health`, `/api/incidents`, `/api/events`, `WS /ws/events`
- Data & ML: `/api/data/quality-report`, `/api/data/terrain`, `/api/data/resources`, `/api/ml/metrics`, `/api/ml/terrain-risk`, `/api/ml/predict-transition`
- Blackout, Assessments & Engines: `/api/blackout/summary`, `/api/assessments`, `/api/assessments/A1..A7`, `/api/engines`
- Simulation & Optimisation: `/api/simulation/run`, `/api/optimisation/allocate`, `/api/scenarios/compare`
- Agents, Governance & Sync: `/api/agents/run`, `/api/plans/decisions`, `/api/alerts/{id}/ack`, `/api/sync/items`
- Hybrid Field Operations & Multi-Device Sync: `/api/auth/operators`, `/api/auth/session`, `/api/auth/logout`, `/api/devices`, `/api/devices/register`, `/api/devices/{id}/heartbeat`, `/api/sync/batch`, `/api/sync/status`, `/api/sync/conflicts`, `/api/sync/conflicts/{id}/resolve`, `/api/field/incidents`, `/api/field/incidents/{id}/evidence`, `/api/field/evidence/{id}`, `/api/field/units`, `/api/field/units/{id}/status`, `/api/protocols`, `/api/audit/logs`, `/api/ai/hybrid-status`, `/api/ai/assess-incident`
- Adaption AI & Model Registry: `/api/adaption/*`, `/api/models/*`

---

## Deployment (GitHub Pages — `version-5` Only)

The repository includes [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml), which builds and deploys **only** the `version-5` branch (`on.push.branches: [version-5]`) without touching `main` or earlier version branches.

- **Build command:** Runs `npx tsc -b` and `npx vite build --base=/FIRELINE-Wildfire-Intelligence-System/` from `frontend/`, then uploads `frontend/dist` (with subpath-safe `manifest.json` and `sw.js`).
- **One-time GitHub settings:**
  1. **Settings → Pages → Source:** select **GitHub Actions**.
  2. **Settings → Environments → `github-pages` → Deployment branches and tags:** allow **`version-5`**.
  3. Ensure the repository is **public** if using GitHub Free.
- **Public URL:** https://abishek0109.github.io/FIRELINE-Wildfire-Intelligence-System/
- **Note:** Only the standalone offline-first frontend is deployed on GitHub Pages (including IndexedDB persistence, Service Worker caching, cached protocols, cached **The Blackout** & **Why AI** benchmark snapshots, and `OFFLINE_LOCAL_ML`). Central multi-device sync, SQLite storage, WebSocket updates, and Adaption Labs API calls require the optional FastAPI backend running locally or hosted over HTTPS.

---

## Modules Included

1. **Command Center (Overview)** — 4 primary KPIs + readiness strip, interactive Leaflet tactical map (8 toggleable GIS layers), Incident Overview, recent alerts, AI agent activity, system log, and Help guide modal.
2. **Forestverse** — Interactive **64 × 64** cell (4,096 cells, 100 m × 100 m) digital twin with 12 switchable GIS layers, zoom/pan, and clickable cell inspector.
3. **Flamecast** — Rule-based `+10m` to `+60m` spread forecast timeline, arrival estimates, factor breakdown, and area growth chart.
4. **Fire Simulation** — Deterministic propagation engine with clickable ignition cell, Start/Pause/Resume/Step +10m/Reset, playback speed, scenario presets, and live wind/moisture/fuel/suppression sliders.
5. **Priority IQ** — Filterable and sortable asset & settlement prioritisation matrix linked to Forestverse.
6. **BlazeNav** — Tactical routing map showing road closures (`RULE-SAFE-01`), constraints, and fleet positions.
7. **AquaGuard** — Reservoir capacity vs. demand chart, 20% minimum reserve floor monitors, and water allocation registry.
8. **SafeWay** — Advisory-only evacuation risk windows and corridor status (`0` autonomous orders issued).
9. **AlertX** — Searchable, filterable alert centre with Acknowledge and manual Radio Confirm states.
10. **AI Agent Control** — 7 structured software agents (3 Core + 4 Extended) exchanging typed findings with conflict detection and deterministic safety guardrails.
11. **Response Plan & Approval Centre** — Role-gated Approve / Modify / Reject workflow with versioned audit history.
12. **Scenario Analysis** — Controlled Baseline (A) vs. Optimised (B) simulation comparison under identical initial conditions with calculated deltas.
13. **Afterburn** — Post-fire burn scar, affected vegetation breakdown, 200 m infrastructure buffer check, and restoration priorities.
14. **Data Management** — Working CSV/JSON upload with missing-value, duplicate, and unit validation plus `LIVE / CACHED / SIMULATED / UNAVAILABLE` provenance tags.
15. **System Settings** — Offline/degraded mode control, optional online light basemap toggle, FastAPI sync queue, role switcher, and explicit 7-state transmission legend.

---

## Data Honesty & Safety Commitments

- **No fabricated live feeds**: All topography, incidents, weather readings, fleet positions, water capacities, and alerts are clearly labelled `SIMULATED` or `CACHED` demonstration data.
- **No false ML claims**: Forecasts and simulations use documented deterministic demonstration rules rather than a trained ML model or live satellite ingestion.
- **Human authority preserved**: Safety rules (`RULE-SAFE-01`..`04`) are deterministic and cannot be overridden by an LLM. Approving a plan logs governance records only and never dispatches real firefighting teams or issues evacuation orders.

---

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Abishek Palaniappan.
