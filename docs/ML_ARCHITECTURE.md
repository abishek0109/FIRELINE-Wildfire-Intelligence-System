# Local Predictive ML Architecture (`backend/app/ml/`)

## Why Local Numerical ML (Separate from Adaption Labs)
Per Adaption Labs' official documentation (`https://docs.adaptionlabs.ai/`), Adaptive Data and AutoScientist support text-based instruction/preference datasets and language models — **not** raw numerical/geospatial tabular arrays. FIRELINE therefore trains calibrated local tabular classifiers on `historical_transitions_clean.csv` for physical wildfire spread probability.

## Validation Strategy (Leakage-Proof)
- **Dataset:** `data/processed/historical_transitions_clean.csv` (12,000 deduplicated transitions across 120 independent scenarios; positive class rate `0.1967`).
- **Split:** Strict **scenario-grouped split** (zero cross-scenario leakage):
  - Train: scenarios `0–79` (8,000 rows) + 5-fold `GroupKFold` CV
  - Validation: scenarios `80–99` (2,000 rows) — threshold tuning & sigmoid calibration
  - Holdout Test: scenarios `100–119` (2,000 rows)
- **Pipeline hygiene:** `SimpleImputer(strategy="median")` and `StandardScaler()` fitted strictly inside each sklearn `Pipeline`.

## Engineered Features
- Raw: `fuel_density`, `moisture`, `slope_deg`, `wind_toward_target_ms`, `distance_m`
- Engineered: `dry_fuel_index = fuel_density × (1 - moisture)`, `wind_pos_ms = max(0, wind_toward_target_ms)`, `uphill_slope_deg = max(0, slope_deg)`, `is_diagonal = (distance_m > 120)`

## Verified Holdout Results (`backend/models/spread_model_metrics.json`)

| Model | 5-Fold CV ROC-AUC | Holdout ROC-AUC | Holdout PR-AUC | Holdout Brier | Tuned F1 (threshold) |
|---|---|---|---|---|---|
| **Logistic Regression (selected, calibrated)** | **0.8327** | **0.8240** | 0.5400 | **0.1122** | **0.5358** (`t=0.30`) |
| MLP Neural Net (32, 16) | 0.8251 | 0.8223 | **0.5418** | 0.1126 | 0.5350 (`t=0.30`) |
| Random Forest (220 trees, depth 10) | 0.8221 | 0.8170 | 0.5141 | 0.1154 | 0.5057 (`t=0.23`) |
| HistGradientBoosting (depth 6) | 0.8162 | 0.8085 | 0.5022 | 0.1186 | 0.5089 (`t=0.25`) |

**Scientific selection rationale:** Selected `logistic_regression_calibrated` by lowest validation Brier score (proper scoring rule). The underlying synthetic transition hazard is smooth in log-odds space, so the regularized linear model generalizes better and calibrates tighter than deeper tree ensembles.

## Runtime Artifacts & Fallback
- Primary artifact: `backend/models/spread_transition_model.joblib`
- Fallback baseline: `backend/models/spread_baseline_logreg.joblib`
- Static terrain ignition risk layer: `backend/models/terrain_ignition_risk_64x64.json`
- Safe deterministic fallback activates automatically in `predict_single_transition()` if joblib artifacts are missing (`fallbackUsed: true`).
- All 4 models are registered in the Central Model Registry (`backend/fireline.db`, table `model_registry`).

## Re-run Command
```powershell
& "C:\Users\abish\AppData\Local\Programs\Python\Python311\python.exe" -m backend.app.ml.train_models
```
