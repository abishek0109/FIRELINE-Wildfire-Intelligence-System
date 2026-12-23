# Adaption Labs Integration Guide

Official application: https://adaptionlabs.ai/app  
Official documentation: https://docs.adaptionlabs.ai/

## 1. Prerequisites
1. Create an account at https://adaptionlabs.ai/app.
2. Navigate to **Settings → API keys** and generate a new API key.
3. Optional: install the official Python SDK in your backend virtual environment:
   ```powershell
   pip install adaption
   ```
   *(FIRELINE's `AdaptionClient` also works directly via documented `/api/v1/*` REST endpoints using `httpx`, already listed in `backend/requirements.txt`.)*

## 2. Configure Credentials Securely
1. Copy `.env.example` to `.env` in the repository root.
2. Set your key **only** in `.env` (already excluded by `.gitignore`):
   ```env
   ADAPTION_API_KEY=pt_live_your_actual_key_here
   ADAPTION_BASE_URL=https://api.prod.adaptionlabs.ai
   ADAPTION_TIMEOUT_SEC=30
   ```
3. Never commit `.env`, paste the key into frontend code, or hardcode it in Python files.

## 3. Verified Modules & Endpoints
| Backend Module | Purpose |
|---|---|
| `backend/app/services/adaption_client.py` | Authenticated REST/SDK wrapper with timeouts, bounded retries, secret redaction, and honest connection states. |
| `backend/app/services/adaption_datasets.py` | Compatibility guard blocking numerical/geospatial CSVs/rasters; builds traceable seed JSONL (`data/adaption/fireline_decision_support.jsonl`). |
| `backend/app/services/adaption_training.py` | Lists base models, recommends hyperparameters, enforces `approvedByUser=true` before launching AutoScientist, downloads `.tgz` artifacts. |
| `backend/app/services/adaption_models.py` | Central SQLite Model Registry (`LOCAL` + `ADAPTION`) with human approval gate before promoting any model to `ACTIVE_PRODUCTION`. |
| `backend/app/api/adaption.py` | FastAPI endpoints under `/api/adaption/*` and `/api/models/*`. |

## 4. Running Live Workflows (Once `ADAPTION_API_KEY` Is Set)
1. Start the backend (`python run.py` inside `backend/`).
2. Open the frontend → **System Settings** → turn off **Force Offline Mode**.
3. Open **Adaption AI** in the sidebar:
   - Click **Refresh Status** — verify state changes from `CONFIGURATION_REQUIRED` to `CONNECTED`.
   - Click **Validate** on `fireline_decision_support.jsonl` → verify `ELIGIBLE`.
   - Click **Validate** on `historical_transitions_clean.csv` → verify `BLOCKED` (routed to `LOCAL_PYTHON_ML`).
   - Click **Submit** on `fireline_decision_support.jsonl` to upload to Adaptive Data.
   - Use `/api/adaption/datasets/adapt` to optimize/ground prompts.
   - Use `/api/adaption/autoscientist/models` and `/api/adaption/autoscientist/recommend-hyperparams` to inspect base models & defaults.
   - Submit an approved AutoScientist run via `POST /api/adaption/autoscientist/experiments` with `"approvedByUser": true`.
   - Download the finished artifact via `POST /api/adaption/autoscientist/experiments/{experiment_id}/download` — it auto-registers in the Central Model Registry as `CANDIDATE / PENDING_APPROVAL`.
   - Explicitly approve & promote in the **Adaption AI** Model Registry table (authorised roles only).

## 5. Offline / Degraded Mode
If `ADAPTION_API_KEY` is missing or internet access drops:
- Core 64×64 simulation, Blackout reconstruction, local ML inference, resource optimisation, and 7-agent coordination continue uninterrupted.
- Adaption upload/training requests record `PENDING_CONFIG` or `QUEUED_OFFLINE` entries in SQLite (`adaption_jobs`).
