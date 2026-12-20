# FIRELINE — AI-Powered Wildfire Intelligence & Command System (`version-4`)

**PREDICT. PREVENT. ADAPT. CONTAIN.**

> **Branch:** `version-4` — Deep Forest-Pine & Ivory Command Interface Edition  
> **Live Demo (GitHub Pages):** https://abishek0109.github.io/FIRELINE-Wildfire-Intelligence-System/  
> Built for **Ooty Hacks 2026 — Mission 01: The FIRELINE**.

FIRELINE is an offline-capable, local-first wildfire intelligence, simulation, and human-in-the-loop decision-support command platform. It **never** autonomously dispatches physical firefighting teams, issues evacuation orders, or disguises simulated data as live satellite feeds.

---

## What's New in `version-4`

- **Forest-Pine & Ivory Design System**: Deep evergreen pine collapsible sidebar (`#102B24`), recessed Active Incident switcher card, clean white breadcrumb header (`FIRELINE > Overview`), pastel-accented KPI cards, warm off-white canvas (`#F6F8F6`), hairline-bordered cards, and solid forest-emerald primary CTAs (`#1F6B4E`).
- **Offline-Safe Light Cartographic GIS**: Leaflet tactical vector map styled for crisp readability in the light workspace, with optional online light basemap toggle in System Settings.
- **Interactive Help & Keyboard Support**: Command Center Help modal rendered above Leaflet panes with `Escape`-key dismissal.
- **Zero-Error Offline First Startup**: Defaults to standalone local mode (`offlineModeForced: true`) so the frontend runs smoothly with zero console/CORS errors when the FastAPI backend is not started, while keeping one-click API linking inside System Settings.
- **Spacious Responsive Grids**: Refined 3×2 KPI layouts on Fire Simulation and Scenario Analysis, non-wrapping badges, and crisp chart gridlines/tooltips across every Recharts visualization.
- **Branch-Scoped GitHub Pages Deployment**: Includes `.github/workflows/deploy-pages.yml` to automatically build and publish **only** the `version-4` standalone frontend to GitHub Pages with subpath-safe asset URLs.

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

#### Available API & WebSocket Endpoints
- `GET /api/health` — Backend status check
- `GET /api/incidents` — Seeded incident list
- `GET /api/events` — Audit and system event log
- `POST /api/simulation/run` — Execute deterministic 64×64 simulation
- `POST /api/agents/run` — Evaluate deterministic safety rules & inter-agent conflicts
- `GET /api/plans/decisions` / `POST /api/plans/decisions` — Record human plan decisions
- `POST /api/alerts/{alert_id}/ack` — Acknowledge alert
- `GET /api/datasets` / `POST /api/datasets/upload` — Upload & validate CSV/JSON datasets
- `WS /ws/events` — Real-time local event stream

---

## Deployment (GitHub Pages — `version-4` Only)

The repository includes [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml), which builds and deploys **only** the `version-4` branch (`on.push.branches: [version-4]`) without touching `main` or earlier version branches.

- **Build command:** Runs `npx tsc -b` and `npx vite build --base=/FIRELINE-Wildfire-Intelligence-System/` from `frontend/`, then uploads `frontend/dist`.
- **One-time GitHub settings:**
  1. **Settings → Pages → Source:** select **GitHub Actions**.
  2. **Settings → Environments → `github-pages` → Deployment branches and tags:** allow **`version-4`**.
  3. Ensure the repository is **public** if using GitHub Free.
- **Public URL:** https://abishek0109.github.io/FIRELINE-Wildfire-Intelligence-System/
- **Note:** Only the standalone offline frontend is deployed on GitHub Pages; the optional FastAPI backend runs locally.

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
