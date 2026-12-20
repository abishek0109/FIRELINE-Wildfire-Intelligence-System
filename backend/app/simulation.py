"""Deterministic 64x64 demonstration wildfire simulation engine (FastAPI mirror)."""

from __future__ import annotations

import math
from typing import Any

GRID_SIZE = 64
SIM_INTERVAL_MIN = 10


def _det_rand(step: int, r: int, c: int, nr: int, nc: int) -> float:
    val = math.sin(step * 91.7 + r * 37.3 + c * 17.9 + nr * 53.1 + nc * 11.7) * 43758.5453
    return val - math.floor(val)


def run_demo_simulation(
    ignition_row: int = 28,
    ignition_col: int = 24,
    steps: int = 12,
    wind_speed_kmh: float = 32.0,
    wind_dir_deg: float = 68.0,
    moisture_pct: float = 19.0,
    suppression_strength: float = 0.0,
) -> dict[str, Any]:
    """Run a deterministic cellular-automata spread simulation on a 64x64 grid.

    Each cell represents 100m x 100m (1 ha); each step represents 10 minutes.
    Clearly labelled as a demonstration rule-based engine.
    """
    states = [[0] * GRID_SIZE for _ in range(GRID_SIZE)]
    burn_age = [[0] * GRID_SIZE for _ in range(GRID_SIZE)]
    r0 = max(0, min(GRID_SIZE - 1, ignition_row))
    c0 = max(0, min(GRID_SIZE - 1, ignition_col))
    states[r0][c0] = 1

    wind_rad = math.radians(wind_dir_deg - 90.0)
    w_c = math.cos(wind_rad)
    w_r = math.sin(wind_rad)

    wind_base = min(2.1, wind_speed_kmh / 24.0)
    moisture_factor = max(0.28, 1.35 - (moisture_pct / 100.0) * 1.45)

    neighbors = [
        (-1, 0, 1.0),
        (1, 0, 1.0),
        (0, -1, 1.0),
        (0, 1, 1.0),
        (-1, -1, 0.72),
        (-1, 1, 0.72),
        (1, -1, 0.72),
        (1, 1, 0.72),
    ]

    timeline: list[dict[str, Any]] = []

    def snapshot(step_num: int) -> dict[str, Any]:
        active = burned = contained = perim = 0
        for r in range(GRID_SIZE):
            for c in range(GRID_SIZE):
                st = states[r][c]
                if st == 1:
                    active += 1
                elif st == 2:
                    burned += 1
                elif st == 3:
                    contained += 1
                if st in (1, 2):
                    for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        nr, nc = r + dr, c + dc
                        if nr < 0 or nr >= GRID_SIZE or nc < 0 or nc >= GRID_SIZE or states[nr][nc] not in (1, 2):
                            perim += 1
        return {
            "step": step_num,
            "elapsedMin": step_num * SIM_INTERVAL_MIN,
            "activeCells": active,
            "burnedCells": burned,
            "containedCells": contained,
            "burnedAreaHa": round(active + burned + contained * 0.5, 1),
            "perimeterKm": round(perim * 0.1, 2),
        }

    timeline.append(snapshot(0))

    for s in range(1, max(1, min(36, steps)) + 1):
        new_ignitions: list[tuple[int, int]] = []
        for r in range(GRID_SIZE):
            for c in range(GRID_SIZE):
                if states[r][c] != 1:
                    continue
                if suppression_strength > 0 and s >= 2:
                    dist = math.hypot(r - r0, c - c0)
                    chance = suppression_strength * (0.42 if dist <= 7 else 0.14)
                    if _det_rand(s + 7, r, c, r, c) < chance:
                        states[r][c] = 3
                        continue
                burn_age[r][c] += 1
                if burn_age[r][c] >= 4:
                    states[r][c] = 2

                for dr, dc, d_weight in neighbors:
                    nr, nc = r + dr, c + dc
                    if 0 <= nr < GRID_SIZE and 0 <= nc < GRID_SIZE and states[nr][nc] == 0:
                        length = math.hypot(dr, dc)
                        align = (dr / length) * w_r + (dc / length) * w_c
                        w_bonus = max(0.28, 1.0 + align * wind_base * 0.95)
                        prob = 0.24 * d_weight * moisture_factor * w_bonus
                        if suppression_strength > 0:
                            prob *= max(0.2, 1.0 - suppression_strength * 0.72)
                        if _det_rand(s, r, c, nr, nc) < min(0.95, max(0.0, prob)):
                            new_ignitions.append((nr, nc))

        for nr, nc in new_ignitions:
            if states[nr][nc] == 0:
                states[nr][nc] = 1
        timeline.append(snapshot(s))

    return {
        "modelType": "Rule-based Cellular Automata (Demonstration)",
        "gridSize": GRID_SIZE,
        "cellSizeM": 100,
        "intervalMin": SIM_INTERVAL_MIN,
        "dataStatus": "SIMULATED",
        "timeline": timeline,
        "finalMetrics": timeline[-1],
    }
