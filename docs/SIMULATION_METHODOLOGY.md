# Simulation Methodology & Assumptions (`backend/app/simulation.py` & `frontend/src/engine/simulator.ts`)

## Fixed Operational Constraints (`PS1_1.pdf`)
- **Spatial grid:** `64 × 64` cells (`4,096` cells, `C0000`–`C4095`).
- **Cell resolution:** `100 m × 100 m` (`1.0 ha` per cell; total domain `6.4 km × 6.4 km`).
- **Time step:** `10 minutes` per step.
- **Offline operation:** Zero external network requirement.

## Physical & Environmental Inputs
- **Terrain (`data/processed/terrain_64x64.json`):** Elevation (m), slope (°), aspect (°), fuel density (0–1), fuel moisture (0–1), land cover (`forest`, `grass`, `shrub`, `rock`), burnable barrier mask (`206` rock barrier cells).
- **Weather forcing:** Wind speed (km/h → m/s), wind bearing **blowing toward** (0°=N, 90°=E, 180°=S, 270°=W), moisture shift (%), temperature (°C), relative humidity (%), optional rainfall (mm/h), and optional dynamic `wind_schedule` for wind shifts.
- **Suppression & interventions:** Explicit `firebreak_cells` (impassable barrier lines tested in A5 Firewall), explicit `suppressed_by_step` schedules driven by real `resources.csv` unit routes/capacity/cooldown, or diffuse `suppression_strength`.

## Spread Transition Coupling
- **Backend default (`use_ml_model=True`):** 8-neighbor transition probability (`100 m` cardinal, `141.42 m` diagonal) predicted by the locally trained, calibrated spread classifier (`logistic_regression_calibrated`) over `(fuel_density, moisture, slope_deg, wind_toward_target_ms, distance_m)` plus engineered features.
- **Deterministic heuristic mode (`use_ml_model=False` / browser offline mirror):** Rothermel-inspired multiplicative rule combining wind alignment, uphill slope bonus, fuel flammability, moisture damping, temperature, and humidity.
- **Deterministic reproducibility:** Seeded hash-sin PRNG (`seed=42` default) guarantees byte-identical replays for identical initial conditions.

## The Blackout Hybrid Reconstruction (`backend/app/blackout.py`)
- **Causal guarantee:** At every checkpoint `cutoff_step`, strictly filters `available_step <= cutoff_step` and `is_valid == 1` across `thermal_packets_clean.csv` and `weather_packets_clean.csv`.
- **Verified `CAL01` mean metrics (5 checkpoints):**
  - `affected_now`: ROC-AUC **`0.9277`**, PR-AUC **`0.8223`**, F1 **`0.7885`**, IoU **`0.6579`**, Brier **`0.09756`**
  - `burning_now`: ROC-AUC **`0.8448`**, PR-AUC **`0.1959`**, Brier **`0.06910`**
  - `new_affected_3` (+30m): ROC-AUC **`0.7487`**, Brier **`0.05190`**
  - `new_affected_6` (+60m): ROC-AUC **`0.7676`**, Brier **`0.09962`**
- **Blind exports:** 10 CSVs written under `data/processed/blackout/` (`BLIND01_step*_forecast.csv`, `BLIND02_step*_forecast.csv`).

## Scientific Limitations
- Discrete cellular automaton — does **not** model long-range ember spotting, crown-fire transitions, or 3D coupled fire-atmosphere plumes.
- Pairwise neighbor independence assumption in mean-field probabilistic propagation.
- Hackathon decision-support prototype — **not** a certified operational solver (compare FARSITE/Prometheus).
