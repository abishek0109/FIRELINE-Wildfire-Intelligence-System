"""Runtime inference interface for locally trained wildfire prediction models."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

from .train_models import ENGINEERED_FEATURES, MODELS_DIR, train_spread_models

_LOADED_BUNDLE: dict[str, Any] | None = None
_LOADED_FALLBACK: dict[str, Any] | None = None


def _ensure_artifacts() -> None:
    if not (MODELS_DIR / "spread_transition_model.joblib").exists():
        train_spread_models(register_in_db=True)


def get_spread_model_bundle(use_fallback: bool = False) -> dict[str, Any]:
    global _LOADED_BUNDLE, _LOADED_FALLBACK
    _ensure_artifacts()
    if use_fallback:
        if _LOADED_FALLBACK is None:
            _LOADED_FALLBACK = joblib.load(MODELS_DIR / "spread_baseline_logreg.joblib")
        return _LOADED_FALLBACK
    if _LOADED_BUNDLE is None:
        _LOADED_BUNDLE = joblib.load(MODELS_DIR / "spread_transition_model.joblib")
    return _LOADED_BUNDLE


def get_model_metrics() -> dict[str, Any]:
    path = MODELS_DIR / "spread_model_metrics.json"
    if not path.exists():
        return train_spread_models(register_in_db=True)
    return json.loads(path.read_text(encoding="utf-8"))


def get_terrain_ignition_risk() -> dict[str, Any]:
    path = MODELS_DIR / "terrain_ignition_risk_64x64.json"
    if not path.exists():
        train_spread_models(register_in_db=True)
    return json.loads(path.read_text(encoding="utf-8"))


def predict_transition_probabilities(
    rows: list[dict[str, float]],
    *,
    use_fallback: bool = False,
) -> list[float]:
    bundle = get_spread_model_bundle(use_fallback=use_fallback)
    df = pd.DataFrame(rows)
    for col in ("fuel_density", "moisture", "slope_deg", "wind_toward_target_ms", "distance_m"):
        if col not in df.columns:
            df[col] = 0.0
    df["dry_fuel_index"] = df["fuel_density"] * (1.0 - df["moisture"].fillna(0.25))
    df["wind_pos_ms"] = np.maximum(0.0, df["wind_toward_target_ms"])
    df["uphill_slope_deg"] = np.maximum(0.0, df["slope_deg"])
    df["is_diagonal"] = (df["distance_m"] > 120.0).astype(float)
    probs = bundle["model"].predict_proba(df[ENGINEERED_FEATURES])[:, 1]
    return [float(max(0.0, min(1.0, p))) for p in probs]


def predict_single_transition(
    fuel_density: float,
    moisture: float,
    slope_deg: float,
    wind_toward_target_ms: float,
    distance_m: float = 100.0,
) -> dict[str, Any]:
    try:
        bundle = get_spread_model_bundle()
        prob = predict_transition_probabilities(
            [
                {
                    "fuel_density": fuel_density,
                    "moisture": moisture,
                    "slope_deg": slope_deg,
                    "wind_toward_target_ms": wind_toward_target_ms,
                    "distance_m": distance_m,
                }
            ]
        )[0]
        return {
            "ignitionProbability": round(prob, 4),
            "modelName": bundle["modelName"],
            "modelVersion": bundle["version"],
            "threshold": bundle["optimalThreshold"],
            "fallbackUsed": False,
            "dataStatus": "LOCAL_ML_INFERENCE",
        }
    except Exception:
        # Transparent deterministic fallback if joblib artifact is unavailable
        base = 0.12 + 0.5 * fuel_density * (1.0 - moisture) + max(0.0, slope_deg) * 0.008 + max(0.0, wind_toward_target_ms) * 0.03
        if distance_m > 120.0:
            base *= 0.72
        prob = 1.0 / (1.0 + math.exp(-(base * 4.0 - 2.0)))
        return {
            "ignitionProbability": round(prob, 4),
            "modelName": "deterministic_logistic_fallback",
            "modelVersion": "fallback-1.0",
            "threshold": 0.5,
            "fallbackUsed": True,
            "dataStatus": "FALLBACK_HEURISTIC",
        }
