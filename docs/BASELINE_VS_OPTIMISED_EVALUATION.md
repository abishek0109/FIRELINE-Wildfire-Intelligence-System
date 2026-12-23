# Baseline vs Optimised Controlled Evaluation

Implemented in `backend/app/optimisation.py` (`run_controlled_comparison`) and mirrored offline in `frontend/src/engine/scenarios.ts` (all hardcoded demo deltas and `baseTravel = 14.2` removed).

## Experimental Controls (Identical Initial Conditions)
- Ignition cell: `C2015` / `(row=31, col=31)`
- Grid: `64 × 64` processed `terrain_64x64.json` (`100 m` cell, `10 min` step)
- Duration: `12` steps (`120 min`)
- Wind: `22.0 km/h` blowing toward `68°` (ENE)
- Moisture: `22.0%` | Temp: `27.0°C` | RH: `35.0%`
- PRNG seed: `42` (byte-identical baseline replay)
- Spread model: `logistic_regression_calibrated` (`use_ml_model=True`)

## Verified Computed Results (`run_controlled_comparison`, 2026-12-23)

| Metric | Scenario A: Baseline (0 units) | Scenario B: Optimised (`U1–U6` Hungarian + Dijkstra) | Computed Delta |
|---|---|---|---|
| **Burned Area (ha)** | `116.0 ha` | **`31.0 ha`** | **`-85.0 ha (-73.3%)`** |
| **Active Cells (end)** | `81` | `14` | `-67` |
| **Burned-Out Cells** | `35` | `13` | `-22` |
| **Contained Cells** | `0` | `8` | `+8` |
| **Perimeter (km)** | `11.8 km` | **`5.6 km`** | **`-6.2 km`** |
| **Containment Time** | Uncontained (>120m) | Uncontained (>120m) | Pending full stop |
| **Est. Water Consumed** | `0.0 kL` | `14.4 kL` *(est. @ 1.8 kL/cell)* | `+14.4 kL` |
| **Total Travel Distance** | `0.0 km` | **`23.97 km`** *(Dijkstra routed)* | `+23.97 km` |
| **Units Deployed** | `0` | `6` (`U1–U6`) | `+6` |
| **Protected Area** | `0.0 ha` | **`85.0 ha`** | `+85.0 ha` |

## Additional Counterfactual: A5 Firewall Fuel Break (100 min, seed=42)
- No firebreak: `77.0 ha`
- 9-cell perpendicular downwind break: **`68.0 ha`** (**`9.0 ha` saved, `11.7%` reduction**)
- Limitation: assumes fuel break is constructed prior to flame arrival (crew construction time not modelled).
