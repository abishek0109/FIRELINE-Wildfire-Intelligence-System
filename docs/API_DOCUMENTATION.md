# FIRELINE API Documentation (FastAPI v2.0.0)

Interactive OpenAPI docs available locally at `http://127.0.0.1:8000/docs` when running the backend.

## Core & Health
- `GET /api/health` — Backend status, version, offline-capable local ML mode
- `GET /api/incidents` — Incident list (SQLite)
- `GET /api/events?limit=50` — Audit & system event log
- `WS /ws/events` — Real-time local WebSocket stream

## Data Pipeline & Official Datasets
- `GET /api/data/quality-report` — Full A1 provenance & quality report (`data_quality_report.json`)
- `POST /api/data/pipeline/run` — Re-run reproducible 64×64 preprocessing pipeline
- `GET /api/data/terrain` — Processed 64×64 terrain array JSON
- `GET /api/data/resources` — Processed `core_reference/resources.csv` units (`U1–U6`)
- `GET /api/datasets` / `POST /api/datasets/upload` — User CSV/JSON upload & validation

## Local Predictive ML
- `GET /api/ml/metrics` — Scenario-grouped CV & holdout test metrics (4 models)
- `GET /api/ml/terrain-risk` — Cell-level ignition probability array (4,096 cells)
- `POST /api/ml/predict-transition` — Single neighbor spread probability (+ fallback status)

## The Blackout (Partial Observability)
- `GET /api/blackout/summary` — Causal check status, `CAL01` metrics & 15 checkpoint summaries
- `POST /api/blackout/run` — Re-run hybrid causal assimilation & export `BLIND01`/`BLIND02` CSVs

## Assessments (A1–A7) & Five Engines
- `GET /api/assessments` — Run & return all 7 assessments (A1–A7)
- `GET /api/assessments/{A1..A7}` — Single assessment output
- `GET /api/engines` — Five Engines (`FIRECAST`, `FIREGUARD`, `FIRESENTINEL`, `FIRETWIN`, `FIRESHIELD`)

## Simulation, Optimisation & Comparison
- `POST /api/simulation/run` — Run 64×64 ML-coupled or rule-based simulation (`seed`, `useRealTerrain`, `useMlModel`, `rainfallMmH`)
- `POST /api/optimisation/allocate` — Hungarian + terrain-weighted Dijkstra unit allocation
- `POST /api/scenarios/compare` — Controlled Baseline vs Optimised comparison (identical initial state)

## Multi-Agent Coordination, Plans, Alerts & Sync
- `POST /api/agents/run` — Execute 7-agent orchestrator returning typed findings, event envelopes, conflicts & `whyAi`
- `GET /api/plans/decisions` / `POST /api/plans/decisions` — Role-gated governance decisions (read-only → HTTP `403`)
- `POST /api/alerts/{alert_id}/ack` — Acknowledge alert
- `POST /api/sync/items` / `GET /api/sync/items` — Idempotent UUID-based offline sync ingestion

## Adaption Labs & Central Model Registry
- `GET /api/adaption/status` — Connection state (`CONNECTED` / `CONFIGURATION_REQUIRED` / `INVALID_API_KEY` / `OFFLINE_DEGRADED`)
- `GET /api/adaption/datasets/catalog` — Eligible text vs blocked numerical/geospatial datasets
- `POST /api/adaption/datasets/build-seed` — Generate traceable seed JSONL (`fireline_decision_support.jsonl`)
- `POST /api/adaption/datasets/validate` — Compatibility guard check
- `POST /api/adaption/datasets/upload` — Submit eligible text dataset (queues on config/offline error)
- `POST /api/adaption/datasets/adapt` — Trigger Adaptive Data optimization
- `GET /api/adaption/datasets/remote` | `/{id}/status` | `/{id}/evaluation` | `POST /{id}/download`
- `GET /api/adaption/autoscientist/models` | `POST /recommend-hyperparams`
- `POST /api/adaption/autoscientist/experiments` *(requires `approvedByUser: true`)*
- `GET /api/adaption/autoscientist/experiments` | `/{id}` | `POST /{id}/cancel` | `POST /{id}/download`
- `GET /api/adaption/jobs` — Logged/queued Adaption jobs
- `GET /api/models` | `GET /api/models/{id}` | `POST /api/models/register` | `POST /api/models/{id}/approve`
