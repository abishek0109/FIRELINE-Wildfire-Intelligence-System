# Data Processing Pipeline (`backend/app/data_pipeline.py`)

## Principles
- **Raw immutability:** All files inside `PS1_THE_BLACKOUT_Wind_Shift_Datasets/` are read-only and SHA-256 hashed for provenance.
- **Separation:** Cleaned, standardized, and derived outputs are stored exclusively under `data/processed/`.
- **Honest imputation:** Imputed values carry explicit flags (`fuel_density_imputed`, `fuel_moisture_imputed`, `wind_speed_imputed`, `data_source = CLEANED_IMPUTED`).
- **Offline independence:** Pipeline runs 100% locally with no network dependency.

## Verified Execution Summary (`data/processed/data_quality_report.json`)
- **Pipeline version:** `2.0.0`
- **Grid spec:** `64 × 64` cells, `100 m` resolution, `10 min` interval
- **Complete 64×64 alignment:** `true` (4,096 unique cells `C0000`–`C4095`)
- **Total exact duplicates removed:** `1,770`

| Dataset | Raw Rows | Clean / Valid Rows | Exact Dups Removed | Key Repairs Applied |
|---|---|---|---|---|
| `terrain.csv` | 4,186 | 4,096 | 90 | 180 `ft → m` conversions; 70 `-999.0` fuel sentinels masked; 130 missing moistures imputed (land-cover median); 195 total imputed cells flagged; `slope_deg`, `aspect_deg`, `burnable` (3,890 burnable, 206 rock) derived. |
| `weather.csv` | 1,571 | 1,536 | 35 | 794 `km/h → m/s` conversions; 75 missing/invalid wind speeds imputed (hourly median); circular mean for `wind_from_deg` / `wind_to_deg`; 64 stations × 24 hours verified. |
| `historical_transitions.csv` | 12,120 | 12,000 | 120 | 120 scenarios × 100 transitions verified; 300 raw missing `moisture` values retained with `moisture_imputed` flag so ML CV imputers fit strictly inside folds; positive rate `0.1967`. |
| `resources.csv` | 6 | 6 | 0 | Parsed `start_cell` → `(startRow, startCol)`; exported JSON for backend & offline frontend. |
| `thermal_packets.csv` | 60,533 | 59,179 dedup / 54,167 valid | 1,354 | 27,162 `pct → fraction` conversions; 5,012 quarantined (`SENTINEL_NEG999`: 2,049, `MISSING`: 1,923, `OUT_OF_RANGE_GT_1`: 684, `NEGATIVE_VALUE`: 356); max latency 12 steps (mean 2.59). |
| `weather_packets.csv` | 4,087 | 3,916 dedup | 171 | 1,972 `km/h → m/s` conversions; invalid field flags (`wind_speed_ms`: 351, `wind_from_deg`: 343, `temp_c`: 248, `humidity_pct`: 315); max latency 12 steps (mean 2.20). |

## Re-run Command
```powershell
& "C:\Users\abish\AppData\Local\Programs\Python\Python311\python.exe" -m backend.app.data_pipeline
```
