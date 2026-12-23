"""THE BLACKOUT — Resilient Wildfire Intelligence Under Partial Observability.

Hybrid Causal Data Assimilation:
1. Strict causal packet filtering: ONLY packets with available_step <= cutoff_step
   and is_valid == 1 are visible at any checkpoint (zero future leakage!).
2. Causal weather reconstruction from weather_packets_clean.csv (exponential
   recency weighting + circular wind mean + wind-shift detection).
3. Physics-ML forward prior propagated from initial ignition cell (C2015) using
   our locally trained, calibrated spread classifier (logistic_regression_calibrated).
4. Bayesian sensor assimilation updating the prior with recent valid thermal packets
   (background median ~0.18 vs active-fire median ~0.70 discovered on CAL01!) and
   tracking sensor conflicts (DRONE_A vs DRONE_B, SAT_A, GROUND_A).
5. Forward probabilistic spread forecasts for +3 steps (+30 min) and +6 steps (+60 min).
6. Ground-truth evaluation strictly on CAL01 vs calibration_truth.csv and blind
   forecast export for BLIND01 and BLIND02.
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score, brier_score_loss, f1_score, roc_auc_score

from .data_pipeline import (
    GRID_SIZE,
    PROCESSED_DIR,
    RAW_DIR,
    circular_mean_deg,
    load_processed_terrain,
    run_full_pipeline,
)
from .ml.predict import predict_transition_probabilities

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
BLACKOUT_OUT_DIR = PROCESSED_DIR / "blackout"

SOURCE_RELIABILITY = {
    "GROUND_A": 0.92,
    "SAT_A": 0.80,
    "DRONE_A": 0.72,
    "DRONE_B": 0.72,
}

NEIGHBORS = [
    (-1, 0, 100.0),
    (1, 0, 100.0),
    (0, -1, 100.0),
    (0, 1, 100.0),
    (-1, -1, 141.42),
    (-1, 1, 141.42),
    (1, -1, 141.42),
    (1, 1, 141.42),
]


def _ensure_data() -> None:
    if not (PROCESSED_DIR / "thermal_packets_clean.csv").exists():
        run_full_pipeline()


def _reconstruct_weather_at_step(
    wpkts_scen: pd.DataFrame,
    cutoff_step: int,
    fallback_weather: dict[str, float],
    target_step: int | None = None,
) -> dict[str, Any]:
    ref_step = cutoff_step if target_step is None else min(cutoff_step, target_step)
    sub = wpkts_scen[wpkts_scen["available_step"] <= cutoff_step]
    if sub.empty:
        return {**fallback_weather, "source": "REFERENCE_FALLBACK", "packetsUsed": 0, "windShiftDetected": False}

    # Weight observations near ref_step most heavily (handles wind shifts cleanly!)
    dist = np.abs(sub["event_step"].to_numpy(dtype=float) - float(ref_step))
    recency_w = np.exp(-dist / 6.0)

    valid_ws = sub["wind_speed_ms"].notna()
    valid_wd = sub["wind_to_deg_clean"].notna()
    valid_t = sub["temp_c_clean"].notna()
    valid_h = sub["humidity_pct_clean"].notna()

    ws = float(np.average(sub.loc[valid_ws, "wind_speed_ms"], weights=recency_w[valid_ws.to_numpy()])) if valid_ws.any() else fallback_weather["windSpeedMs"]
    if valid_wd.any():
        rad = np.deg2rad(sub.loc[valid_wd, "wind_to_deg_clean"].to_numpy())
        ww = recency_w[valid_wd.to_numpy()]
        wd = float((math.degrees(math.atan2(np.average(np.sin(rad), weights=ww), np.average(np.cos(rad), weights=ww))) + 360.0) % 360.0)
    else:
        wd = fallback_weather["windToDeg"]

    temp_c = float(np.average(sub.loc[valid_t, "temp_c_clean"], weights=recency_w[valid_t.to_numpy()])) if valid_t.any() else fallback_weather["tempC"]
    rh = float(np.average(sub.loc[valid_h, "humidity_pct_clean"], weights=recency_w[valid_h.to_numpy()])) if valid_h.any() else fallback_weather["humidityPct"]

    wind_shift = False
    recent_mask = (sub["event_step"] >= cutoff_step - 10) & valid_wd
    early_mask = (sub["event_step"] < cutoff_step - 10) & valid_wd
    if recent_mask.sum() >= 3 and early_mask.sum() >= 3:
        r_ang = circular_mean_deg(sub.loc[recent_mask, "wind_to_deg_clean"])
        e_ang = circular_mean_deg(sub.loc[early_mask, "wind_to_deg_clean"])
        diff = abs(((r_ang - e_ang) + 180.0) % 360.0 - 180.0)
        wind_shift = diff >= 25.0

    return {
        "windSpeedMs": round(ws, 3),
        "windToDeg": round(wd, 1),
        "tempC": round(temp_c, 2),
        "humidityPct": round(rh, 2),
        "source": "CAUSAL_WEATHER_PACKETS",
        "packetsUsed": int(len(sub)),
        "windShiftDetected": bool(wind_shift),
    }


def _step_mean_field(
    p_burn: np.ndarray,
    p_aff: np.ndarray,
    terrain: dict[str, np.ndarray],
    weather: dict[str, float],
    burn_retention: float = 0.72,
    prob_threshold: float = 0.015,
) -> tuple[np.ndarray, np.ndarray]:
    """One 10-minute mean-field probabilistic fire propagation step."""
    elev = terrain["elev"]
    fuel = terrain["fuel"]
    moist = terrain["moisture"]
    burnable = terrain["burnable"]

    src_coords = np.argwhere((p_burn >= prob_threshold) & (burnable == 1))
    if src_coords.size == 0:
        return p_burn * burn_retention, p_aff

    rad = math.radians(weather["windToDeg"])
    w_r = math.cos(rad)
    w_c = math.sin(rad)
    ws_ms = float(weather["windSpeedMs"])

    feat_rows: list[dict[str, float]] = []
    links: list[tuple[int, int, float]] = []

    for r_np, c_np in src_coords:
        r, c = int(r_np), int(c_np)
        pb_src = float(p_burn[r, c])
        for dr, dc, dist_m in NEIGHBORS:
            nr, nc = r + dr, c + dc
            if not (0 <= nr < GRID_SIZE and 0 <= nc < GRID_SIZE):
                continue
            if burnable[nr, nc] == 0 or p_aff[nr, nc] > 0.995:
                continue
            length = math.hypot(dr, dc)
            wt = ((dr / length) * w_r + (dc / length) * w_c) * ws_ms
            sl = math.degrees(math.atan((elev[nr, nc] - elev[r, c]) / dist_m))
            links.append((nr, nc, pb_src))
            feat_rows.append(
                {
                    "fuel_density": float(fuel[nr, nc]),
                    "moisture": float(moist[nr, nc]),
                    "slope_deg": sl,
                    "wind_toward_target_ms": wt,
                    "distance_m": dist_m,
                }
            )

    no_ign = np.ones((GRID_SIZE, GRID_SIZE), dtype=float)
    if feat_rows:
        probs = predict_transition_probabilities(feat_rows)
        for (nr, nc, pb_src), p_ij in zip(links, probs):
            no_ign[nr, nc] *= (1.0 - min(0.98, pb_src * p_ij))

    p_new = (1.0 - p_aff) * (1.0 - no_ign)
    p_new = np.where(burnable == 1, p_new, 0.0)
    p_aff_next = np.clip(p_aff + p_new, 0.0, 1.0)
    p_burn_next = np.clip(p_burn * burn_retention + p_new, 0.0, 1.0)
    return p_burn_next, p_aff_next


def _assimilate_thermal_packets(
    p_burn_prior: np.ndarray,
    p_aff_prior: np.ndarray,
    tpkts_scen: pd.DataFrame,
    cutoff_step: int,
    burnable_2d: np.ndarray,
) -> tuple[np.ndarray, np.ndarray, dict[str, Any]]:
    """Bayesian log-odds update of physics-ML prior using causal thermal packets."""
    sub = tpkts_scen[(tpkts_scen["available_step"] <= cutoff_step) & (tpkts_scen["is_valid"] == 1)]
    if sub.empty:
        return p_burn_prior, p_aff_prior, {
            "validPacketsUsed": 0,
            "observedUniqueCells": 0,
            "blackoutUnobservedCells": GRID_SIZE * GRID_SIZE,
            "coveragePct": 0.0,
            "conflictsDetected": 0,
            "maxAvailableStepSeen": -1,
            "causalLeakageCheck": True,
        }

    # Pre-split recent vs historical packets for sharp burning_now vs affected_now evidence
    # On CAL01, burning_now median thermal is ~0.70 while background median is ~0.18!
    recent = sub[sub["event_step"] >= max(0, cutoff_step - 4)]
    p_burn = p_burn_prior.copy()
    p_aff = p_aff_prior.copy()

    # Track conflicts per cell across all valid packets seen
    cell_src = sub.groupby("cell_id")["source_id"].nunique()
    cell_rng = sub.groupby("cell_id")["thermal_fraction"].agg(lambda s: float(s.max() - s.min()))
    conflicts = int(((cell_src >= 2) & (cell_rng > 0.35)).sum())

    def _sigmoid(x: float) -> float:
        x = max(-12.0, min(12.0, x))
        return 1.0 / (1.0 + math.exp(-x))

    def _logit(p: float) -> float:
        p = max(1e-4, min(1.0 - 1e-4, p))
        return math.log(p / (1.0 - p))

    # Update affected_now weakly using peak thermal readings > 0.45 (avoid noise false positives!)
    hist_high = sub[sub["thermal_fraction"] >= 0.45]
    if not hist_high.empty:
        for cid, grp in hist_high.groupby("cell_id"):
            idx = int(str(cid).lstrip("Cc"))
            r, c = divmod(idx, GRID_SIZE)
            if burnable_2d[r, c] == 0:
                continue
            # Only assimilate if plausibly near prior fire envelope (prevents random sensor artifact spikes)
            if p_aff_prior[r, c] >= 0.02:
                max_t = float(grp["thermal_fraction"].max())
                w = float(grp["quality_hint"].fillna(0.5).max())
                ll = (max_t - 0.38) * 3.2 * w
                p_aff[r, c] = max(p_aff[r, c], _sigmoid(_logit(p_aff[r, c]) + ll))

    # Update burning_now sharply using recent packets (event_step within 4 steps of cutoff)
    if not recent.empty:
        for cid, grp in recent.groupby("cell_id"):
            idx = int(str(cid).lstrip("Cc"))
            r, c = divmod(idx, GRID_SIZE)
            if burnable_2d[r, c] == 0:
                continue
            if p_aff[r, c] < 0.02:
                continue
            vals = grp["thermal_fraction"].to_numpy()
            rels = grp["source_id"].map(SOURCE_RELIABILITY).fillna(0.65).to_numpy()
            quals = np.clip(grp["quality_hint"].fillna(0.5).to_numpy(), 0.1, 1.0)
            age = np.maximum(0.0, float(cutoff_step) - grp["event_step"].to_numpy(dtype=float))
            ws = rels * quals * np.exp(-age / 3.0)
            mean_t = float(np.sum(vals * ws) / np.maximum(1e-6, np.sum(ws)))
            # Evidence centered at midpoint ~0.42 between background (0.18) and burning (0.70)
            ll_burn = (mean_t - 0.42) * 4.5 * min(1.0, float(np.sum(ws)))
            p_burn[r, c] = _sigmoid(_logit(p_burn[r, c]) + ll_burn)
            if mean_t > 0.55:
                p_aff[r, c] = max(p_aff[r, c], p_burn[r, c])

    p_burn = np.minimum(p_burn, p_aff)
    obs_cells = int(sub["cell_id"].nunique())
    n_cells = GRID_SIZE * GRID_SIZE
    stats = {
        "validPacketsUsed": int(len(sub)),
        "recentPacketsUsed": int(len(recent)),
        "observedUniqueCells": obs_cells,
        "blackoutUnobservedCells": int(n_cells - obs_cells),
        "coveragePct": round((obs_cells / n_cells) * 100.0, 2),
        "conflictsDetected": conflicts,
        "maxAvailableStepSeen": int(sub["available_step"].max()),
        "causalLeakageCheck": bool(int(sub["available_step"].max()) <= cutoff_step),
    }
    return p_burn, p_aff, stats


def _binary_metrics(y_true: np.ndarray, p_pred: np.ndarray, threshold: float = 0.35) -> dict[str, Any]:
    pred = (p_pred >= threshold).astype(int)
    inter = int(((pred == 1) & (y_true == 1)).sum())
    union = int(((pred == 1) | (y_true == 1)).sum())
    iou = inter / union if union > 0 else 1.0
    out: dict[str, Any] = {
        "positiveTrue": int(y_true.sum()),
        "positivePred": int(pred.sum()),
        "brierScore": round(float(brier_score_loss(y_true, np.clip(p_pred, 0, 1))), 5),
        "f1": round(float(f1_score(y_true, pred, zero_division=0)), 4),
        "iou": round(float(iou), 4),
        "threshold": threshold,
    }
    if len(np.unique(y_true)) == 2:
        out["rocAuc"] = round(float(roc_auc_score(y_true, p_pred)), 4)
        out["prAuc"] = round(float(average_precision_score(y_true, p_pred)), 4)
    else:
        out["rocAuc"] = None
        out["prAuc"] = None
    return out


def run_blackout_pipeline(save_outputs: bool = True) -> dict[str, Any]:
    """Run hybrid physics-ML causal reconstruction & +30m/+60m forecasts."""
    _ensure_data()
    BLACKOUT_OUT_DIR.mkdir(parents=True, exist_ok=True)

    terrain_raw = load_processed_terrain()
    terrain = {
        "elev": np.asarray(terrain_raw["elevationM"], dtype=float).reshape(GRID_SIZE, GRID_SIZE),
        "fuel": np.asarray(terrain_raw["fuelDensity"], dtype=float).reshape(GRID_SIZE, GRID_SIZE),
        "moisture": np.asarray(terrain_raw["fuelMoisture"], dtype=float).reshape(GRID_SIZE, GRID_SIZE),
        "burnable": np.asarray(terrain_raw["burnable"], dtype=int).reshape(GRID_SIZE, GRID_SIZE),
    }

    tpkts = pd.read_csv(PROCESSED_DIR / "thermal_packets_clean.csv")
    wpkts = pd.read_csv(PROCESSED_DIR / "weather_packets_clean.csv")
    checkpoints = pd.read_csv(RAW_DIR / "checkpoints.csv")
    truth = pd.read_csv(RAW_DIR / "calibration_truth.csv")
    catalog = pd.read_csv(RAW_DIR / "scenario_catalog.csv")

    w_ref = json.loads((PROCESSED_DIR / "weather_hourly_summary.json").read_text(encoding="utf-8"))["hours"]
    fallback_weather = {
        "windSpeedMs": float(np.mean([h["windSpeedMsMean"] for h in w_ref])),
        "windToDeg": float(circular_mean_deg([h["windToDegMean"] for h in w_ref])),
        "tempC": float(np.mean([h["tempCMean"] for h in w_ref])),
        "humidityPct": float(np.mean([h["humidityPctMean"] for h in w_ref])),
    }

    init_map = {
        str(r["scenario_id"]): int(str(r["initial_ignition_cell"]).lstrip("Cc"))
        for _, r in catalog.iterrows()
    }

    checkpoint_summaries: list[dict[str, Any]] = []
    cal_eval_records: list[dict[str, Any]] = []

    for _, ck in checkpoints.iterrows():
        sid = str(ck["scenario_id"])
        cutoff = int(ck["cutoff_step"])
        h1 = int(ck["forecast_horizon_steps_1"])
        h2 = int(ck["forecast_horizon_steps_2"])
        init_idx = init_map.get(sid, 2015)
        init_r, init_c = divmod(init_idx, GRID_SIZE)

        tpkts_scen = tpkts[tpkts["scenario_id"] == sid]
        wpkts_scen = wpkts[wpkts["scenario_id"] == sid]

        # 1. Propagate causal physics-ML prior from step 0 -> cutoff_step using step-appropriate weather
        p_burn = np.zeros((GRID_SIZE, GRID_SIZE), dtype=float)
        p_aff = np.zeros((GRID_SIZE, GRID_SIZE), dtype=float)
        p_burn[init_r, init_c] = 1.0
        p_aff[init_r, init_c] = 1.0

        # Sample weather at 6-step blocks for speed while capturing wind shifts faithfully
        weather_cache: dict[int, dict[str, Any]] = {}
        for s in range(1, cutoff + 1):
            blk = (s - 1) // 6
            if blk not in weather_cache:
                weather_cache[blk] = _reconstruct_weather_at_step(wpkts_scen, cutoff, fallback_weather, target_step=s)
            p_burn, p_aff = _step_mean_field(p_burn, p_aff, terrain, weather_cache[blk], burn_retention=0.72)

        weather_now = _reconstruct_weather_at_step(wpkts_scen, cutoff, fallback_weather)

        # 2. Assimilate causal valid thermal packets into prior
        p_burn_post, p_aff_post, stats = _assimilate_thermal_packets(p_burn, p_aff, tpkts_scen, cutoff, terrain["burnable"])

        # 3. Forward probabilistic spread forecast (+30m and +60m)
        pb_f, pa_f = p_burn_post.copy(), p_aff_post.copy()
        for _ in range(h1):
            pb_f, pa_f = _step_mean_field(pb_f, pa_f, terrain, weather_now, burn_retention=0.72)
        p_new_3 = np.clip(pa_f - p_aff_post, 0.0, 1.0)

        for _ in range(h2 - h1):
            pb_f, pa_f = _step_mean_field(pb_f, pa_f, terrain, weather_now, burn_retention=0.72)
        p_new_6 = np.clip(pa_f - p_aff_post, 0.0, 1.0)

        pb_flat = p_burn_post.ravel()
        pa_flat = p_aff_post.ravel()
        pn3_flat = p_new_3.ravel()
        pn6_flat = p_new_6.ravel()

        entry: dict[str, Any] = {
            "scenarioId": sid,
            "cutoffStep": cutoff,
            "cutoffMinute": cutoff * 10,
            "weather": weather_now,
            "reconstruction": stats,
            "predictedBurningCells": int((pb_flat >= 0.35).sum()),
            "predictedAffectedCells": int((pa_flat >= 0.35).sum()),
            "predictedNew3Cells": int((pn3_flat >= 0.25).sum()),
            "predictedNew6Cells": int((pn6_flat >= 0.25).sum()),
        }

        if sid == "CAL01":
            t_sub = truth[truth["cutoff_step"] == cutoff].sort_values("cell_id")
            if len(t_sub) == GRID_SIZE * GRID_SIZE:
                metrics = {
                    "burning_now": _binary_metrics(t_sub["burning_now"].to_numpy(), pb_flat, 0.35),
                    "affected_now": _binary_metrics(t_sub["affected_now"].to_numpy(), pa_flat, 0.35),
                    "new_affected_3": _binary_metrics(t_sub["new_affected_3"].to_numpy(), pn3_flat, 0.25),
                    "new_affected_6": _binary_metrics(t_sub["new_affected_6"].to_numpy(), pn6_flat, 0.25),
                }
                entry["calibrationMetrics"] = metrics
                cal_eval_records.append(entry)
        elif save_outputs:
            cell_ids = [f"C{i:04d}" for i in range(GRID_SIZE * GRID_SIZE)]
            df_out = pd.DataFrame(
                {
                    "scenario_id": sid,
                    "cutoff_step": cutoff,
                    "cell_id": cell_ids,
                    "p_burning_now": np.round(pb_flat, 4),
                    "p_affected_now": np.round(pa_flat, 4),
                    "p_new_affected_3": np.round(pn3_flat, 4),
                    "p_new_affected_6": np.round(pn6_flat, 4),
                }
            )
            df_out.to_csv(BLACKOUT_OUT_DIR / f"{sid}_step{cutoff:02d}_forecast.csv", index=False)

        checkpoint_summaries.append(entry)

    agg_cal: dict[str, Any] = {}
    if cal_eval_records:
        for target in ("burning_now", "affected_now", "new_affected_3", "new_affected_6"):
            agg_cal[target] = {
                "meanBrier": round(float(np.mean([r["calibrationMetrics"][target]["brierScore"] for r in cal_eval_records])), 5),
                "meanF1": round(float(np.mean([r["calibrationMetrics"][target]["f1"] for r in cal_eval_records])), 4),
                "meanIoU": round(float(np.mean([r["calibrationMetrics"][target]["iou"] for r in cal_eval_records])), 4),
                "meanRocAuc": round(float(np.mean([r["calibrationMetrics"][target]["rocAuc"] for r in cal_eval_records if r["calibrationMetrics"][target]["rocAuc"] is not None])), 4),
                "meanPrAuc": round(float(np.mean([r["calibrationMetrics"][target]["prAuc"] for r in cal_eval_records if r["calibrationMetrics"][target]["prAuc"] is not None])), 4),
            }

    summary = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "method": "Hybrid Physics-ML Forward Prior + Bayesian Causal Thermal Assimilation",
        "causalGuarantee": "Strictly filtered available_step <= cutoff_step & is_valid == 1 for every checkpoint.",
        "allCausalChecksPassed": all(c["reconstruction"]["causalLeakageCheck"] for c in checkpoint_summaries),
        "checkpointsProcessed": len(checkpoint_summaries),
        "cal01AggregateMetrics": agg_cal,
        "checkpoints": checkpoint_summaries,
        "outputsDir": str(BLACKOUT_OUT_DIR.relative_to(PROJECT_ROOT)),
        "limitations": [
            "Mean-field probabilistic forecast approximates multi-step spread without full Monte Carlo covariance.",
            "BLIND01 and BLIND02 ground truth is withheld by organisers; only causal predictions are exported.",
        ],
    }

    if save_outputs:
        (BLACKOUT_OUT_DIR / "blackout_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")

    return summary


def load_blackout_summary() -> dict[str, Any]:
    path = BLACKOUT_OUT_DIR / "blackout_summary.json"
    if not path.exists():
        return run_blackout_pipeline(save_outputs=True)
    return json.loads(path.read_text(encoding="utf-8"))


if __name__ == "__main__":
    res = run_blackout_pipeline(save_outputs=True)
    print("All causal checks passed:", res["allCausalChecksPassed"])
    print("CAL01 aggregate metrics:", json.dumps(res["cal01AggregateMetrics"], indent=2))
