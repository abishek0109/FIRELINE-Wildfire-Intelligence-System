# Resource Optimisation (`backend/app/optimisation.py`)

## Source Units (`core_reference/resources.csv`)
| Unit ID | Start Cell | Grid (row, col) | Speed (m/min) | Capacity (cells) | Cooldown (min) |
|---|---|---|---|---|---|
| `U1` | `C0000` | (0, 0) | 90 | 8 | 30 |
| `U2` | `C0063` | (0, 63) | 80 | 10 | 40 |
| `U3` | `C4032` | (63, 0) | 75 | 12 | 35 |
| `U4` | `C4095` | (63, 63) | 100 | 6 | 25 |
| `U5` | `C0032` | (0, 32) | 60 | 14 | 50 |
| `U6` | `C2048` | (32, 0) | 85 | 10 | 35 |

## Algorithms Used
1. **Routing — Terrain-Weighted Dijkstra (`dijkstra_route`):**
   - Operates on the exact 64×64 processed terrain grid (100 m cardinal, 141.42 m diagonal).
   - Penalizes steep elevation changes (`1 + |Δelev| / 180`), assigns barrier penalty (`6×`) to non-burnable rock cells, and strictly blocks `closed_cells`.
   - Reports actual Euclidean path distance in metres/kilometres (separate from weighted cost).
   - Fixed bug caught by unit testing: added missing `heapq.heappush(pq, (nd, nr, nc))` during development.
2. **Assignment — Hungarian Algorithm (`scipy.optimize.linear_sum_assignment`):**
   - Minimizes ETA (minutes) minus fuel-priority bonus across units × targets.
   - Guarantees **zero double-booking** (one unit per target cell).
   - Tracks `arrivalStep = ceil(etaMin / 10)`, `capacityCells`, and `cooldownSteps = ceil(cooldownMin / 10)`.
3. **Water Reserve Check (`RULE-SAFE-03`):**
   - Uses a documented planning assumption of **`1.8 kL` per suppressed 100 m × 100 m cell**.
   - Verifies `(waterAvailableKL - estimatedWaterKL) >= waterAvailableKL × 0.20`.

## Limitations
- Estimated travel times assume unobstructed terrain movement without an external road-surface shapefile.
- Water consumption (`1.8 kL/cell`) is explicitly labelled as a planning estimate, not SCADA telemetry.
