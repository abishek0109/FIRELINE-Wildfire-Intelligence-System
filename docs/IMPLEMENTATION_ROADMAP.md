# FIRELINE Implementation Roadmap

Executing in the strict priority order specified in the master prompt:

1. **Priority 1 — Audit & Foundation** *(in progress → completing)*
   - Inspect workspace, git branch (`version-4`), 3 authoritative PDFs, 10 official CSVs, backend, and frontend.
   - Produce the 5 audit/planning documents under `docs/`.
   - Update `backend/requirements.txt` and `.env.example`.

2. **Priority 2 — Reproducible Data Pipeline (`backend/app/data_pipeline.py`)**
   - Keep `PS1_THE_BLACKOUT_Wind_Shift_Datasets/` immutable.
   - Clean & standardize `terrain.csv` (dedup, `ft`→`m`, `-999` masking, spatial median imputation, slope/aspect/burnable derivation on 64×64 grid).
   - Clean & standardize `weather.csv` (dedup, `km/h`→`m/s`, imputation, circular wind mean).
   - Clean `historical_transitions.csv` (dedup, moisture imputation, group-aware split flags).
   - Clean `thermal_packets.csv` and `weather_packets.csv` (dedup, unit conversion, sentinel/outlier flagging while preserving raw rows and arrival latency metadata).
   - Export processed artifacts + `data_quality_report.json` + compact frontend JSON asset for offline 64×64 digital twin.

3. **Priority 3 — Adaption Labs Integration (`backend/app/services/adaption_*.py`, `backend/app/api/adaption.py`)**
   - Implement official Adaption REST/SDK client (`ADAPTION_API_KEY`, `https://docs.adaptionlabs.ai/` endpoints `/api/v1/datasets`, `/adapt`, `/evaluation`, `/download`, `/autoscientist`, `/models`, `/recommend-hyperparams`).
   - Build compatibility guard enforcing text/instruction-only uploads (rejecting raw numerical/geospatial CSVs).
   - Build traceable text-only JSONL dataset (`data/adaption/fireline_decision_support.jsonl`) grounded in verified rules & processed scenario summaries.
   - Build central Model Registry (`LOCAL` + `ADAPTION`) in SQLite requiring explicit human validation/approval before deployment.
   - Add offline degraded queue & dedicated frontend **Adaption AI** view.

4. **Priority 4 — Local Predictive ML (`backend/app/ml/`)**
   - Train & compare spread-transition models on cleaned `historical_transitions.csv` using `GroupKFold` / scenario-grouped train-val-test splits (zero leakage):
     - Baseline: Logistic Regression
     - Advanced: Random Forest, ExtraTrees / HistGradientBoosting, Calibrated Classifier
   - Compute Precision, Recall, F1, ROC-AUC, PR-AUC, Brier score, calibration curve, and feature importance.
   - Train cell-level ignition/vulnerability risk scorer and persist versioned artifacts under `backend/models/` registered in Model Registry.

5. **Priority 5 — Physics-Informed Simulator & Blackout Reconstruction**
   - Upgrade `backend/app/simulation.py` to use real 64×64 terrain, slope, aspect, fuel density, fuel moisture, wind vectors (including wind shifts), firebreaks, water/rock barriers, suppression units (`resources.csv`), and optional ML transition probabilities.
   - Implement `backend/app/blackout.py` for causal (`available_step <= cutoff_step`) sensor fusion, conflict detection (`DRONE_A` vs `DRONE_B`), weather outlier rejection, hidden-state reconstruction, and +30m/+60m probabilistic spread forecasts.
   - Evaluate strictly on `CAL01` vs `calibration_truth.csv`; export `BLIND01` & `BLIND02` checkpoint forecast CSVs.

6. **Priority 6 — Seven Assessments (A1–A7), Five Engines & Seven Agents**
   - Implement `backend/app/assessments.py` (A1–A7) and `backend/app/engines.py` (FIRECAST, FIREGUARD, FIRESENTINEL, FIRETWIN, FIRESHIELD).
   - Upgrade `backend/app/agents.py` to run all 7 specialised agents with typed schemas, event envelopes, conflict detection, deterministic safety locks, and human approval gating.

7. **Priority 7 — Resource Optimisation & Controlled Baseline vs Optimised Comparison**
   - Implement `backend/app/optimisation.py` using `resources.csv` (`speed_m_per_min`, `capacity_cells`, `cooldown_min`), Dijkstra/terrain-cost routing, water-reserve constraints, and `scipy.optimize.linear_sum_assignment` / heuristic priority allocation.
   - Run identical-initial-condition Baseline (no/limited dispatch) vs Optimised (dispatched units + suppression) simulations computing every metric directly (zero hardcoded values).

8. **Priority 8 — Complete Backend API, Offline Sync & Frontend Modules**
   - Wire all new REST endpoints cleanly into `backend/app/main.py` without duplicating existing routes.
   - Add frontend views: **Adaption AI**, **Blackout Intel**, **Firewall**, **AirWatch**, **ResQ AI**, **Why AI**, and connect existing views to real processed data, assessments, ML metrics, and computed scenario comparisons.

9. **Priority 9 — Testing, Defect Fixing & Final Documentation**
   - Write & execute `pytest` suite covering data pipeline, ML, Blackout, simulator, optimisation, assessments, agents, Adaption (mocked vs live-gated), and FastAPI E2E.
   - Run `npx tsc -b` and `npm run build` in `frontend/`.
   - Start backend locally and smoke-test live endpoints in-process/same command.
   - Complete all 18 docs in `docs/` + updated `README.md`.
