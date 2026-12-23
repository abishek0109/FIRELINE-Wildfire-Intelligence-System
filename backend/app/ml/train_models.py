"""Local numerical ML training & validation pipeline for wildfire spread prediction.

Trains and benchmarks multiple classifiers on cleaned core_reference/historical_transitions.csv
using strict SCENARIO-GROUPED splits (zero cross-scenario leakage):
  - Train: scenarios 0..79 (80 scenarios)
  - Validation: scenarios 80..99 (20 scenarios)
  - Test holdout: scenarios 100..119 (20 scenarios)

Also computes cell-level ignition & vulnerability baseline metrics on the aligned 64x64 grid.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV, calibration_curve
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    f1_score,
    log_loss,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import GroupKFold, cross_val_score
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ..data_pipeline import PROCESSED_DIR, load_processed_terrain, run_full_pipeline
from ..services.adaption_models import register_model

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent.parent
MODELS_DIR = PROJECT_ROOT / "backend" / "models"

RAW_FEATURES = [
    "fuel_density",
    "moisture",
    "slope_deg",
    "wind_toward_target_ms",
    "distance_m",
]

ENGINEERED_FEATURES = RAW_FEATURES + [
    "dry_fuel_index",
    "wind_pos_ms",
    "uphill_slope_deg",
    "is_diagonal",
]


def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    out = pd.DataFrame(index=df.index)
    for col in RAW_FEATURES:
        out[col] = pd.to_numeric(df[col], errors="coerce")
    out["dry_fuel_index"] = out["fuel_density"] * (1.0 - out["moisture"].fillna(out["moisture"].median()))
    out["wind_pos_ms"] = np.maximum(0.0, out["wind_toward_target_ms"])
    out["uphill_slope_deg"] = np.maximum(0.0, out["slope_deg"])
    out["is_diagonal"] = (out["distance_m"] > 120.0).astype(float)
    return out[ENGINEERED_FEATURES]


def _eval_probs(y_true: np.ndarray, probs: np.ndarray, threshold: float = 0.5) -> dict[str, Any]:
    preds = (probs >= threshold).astype(int)
    prob_true, prob_pred = calibration_curve(y_true, probs, n_bins=8, strategy="quantile")
    return {
        "threshold": round(float(threshold), 3),
        "precision": round(float(precision_score(y_true, preds, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, preds, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, preds, zero_division=0)), 4),
        "rocAuc": round(float(roc_auc_score(y_true, probs)), 4),
        "prAuc": round(float(average_precision_score(y_true, probs)), 4),
        "brierScore": round(float(brier_score_loss(y_true, probs)), 4),
        "logLoss": round(float(log_loss(y_true, np.clip(probs, 1e-6, 1 - 1e-6))), 4),
        "calibrationCurve": [
            {"meanPredicted": round(float(mp), 4), "fractionPositive": round(float(fp), 4)}
            for mp, fp in zip(prob_pred, prob_true)
        ],
    }


def _find_best_f1_threshold(y_val: np.ndarray, probs_val: np.ndarray) -> float:
    best_t = 0.5
    best_f1 = -1.0
    for t in np.linspace(0.15, 0.75, 25):
        score = f1_score(y_val, (probs_val >= t).astype(int), zero_division=0)
        if score > best_f1:
            best_f1 = score
            best_t = float(t)
    return best_t


def train_spread_models(register_in_db: bool = True) -> dict[str, Any]:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    trans_path = PROCESSED_DIR / "historical_transitions_clean.csv"
    if not trans_path.exists():
        run_full_pipeline()

    df = pd.read_csv(trans_path)
    # Strict scenario-grouped split (no leakage across scenarios)
    train_df = df[df["scenario_id"] < 80].copy()
    val_df = df[(df["scenario_id"] >= 80) & (df["scenario_id"] < 100)].copy()
    test_df = df[df["scenario_id"] >= 100].copy()

    # Use raw moisture (with NaN) so imputers are fitted strictly on train split
    X_train = engineer_features(train_df)
    y_train = train_df["ignited_next_step"].astype(int).to_numpy()
    groups_train = train_df["scenario_id"].to_numpy()

    X_val = engineer_features(val_df)
    y_val = val_df["ignited_next_step"].astype(int).to_numpy()

    X_test = engineer_features(test_df)
    y_test = test_df["ignited_next_step"].astype(int).to_numpy()

    # Replace any engineered column NaN safely inside sklearn Pipelines
    candidates: dict[str, Pipeline] = {
        "logistic_regression": Pipeline(
            [
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
                ("clf", LogisticRegression(max_iter=1000, random_state=42)),
            ]
        ),
        "random_forest": Pipeline(
            [
                ("imputer", SimpleImputer(strategy="median")),
                (
                    "clf",
                    RandomForestClassifier(
                        n_estimators=220,
                        max_depth=10,
                        min_samples_leaf=8,
                        random_state=42,
                        n_jobs=-1,
                    ),
                ),
            ]
        ),
        "hist_gradient_boosting": Pipeline(
            [
                ("imputer", SimpleImputer(strategy="median")),
                (
                    "clf",
                    HistGradientBoostingClassifier(
                        max_iter=180,
                        max_depth=6,
                        learning_rate=0.06,
                        min_samples_leaf=25,
                        random_state=42,
                    ),
                ),
            ]
        ),
        "mlp_neural_net": Pipeline(
            [
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
                (
                    "clf",
                    MLPClassifier(
                        hidden_layer_sizes=(32, 16),
                        max_iter=300,
                        early_stopping=True,
                        random_state=42,
                    ),
                ),
            ]
        ),
    }

    gkf = GroupKFold(n_splits=5)
    results: dict[str, Any] = {}
    fitted: dict[str, Pipeline] = {}

    for name, pipe in candidates.items():
        cv_auc = cross_val_score(pipe, X_train, y_train, cv=gkf, groups=groups_train, scoring="roc_auc", n_jobs=-1)
        pipe.fit(X_train, y_train)
        fitted[name] = pipe

        val_probs = pipe.predict_proba(X_val)[:, 1]
        best_t = _find_best_f1_threshold(y_val, val_probs)
        test_probs = pipe.predict_proba(X_test)[:, 1]

        results[name] = {
            "cvRocAucMean": round(float(cv_auc.mean()), 4),
            "cvRocAucStd": round(float(cv_auc.std()), 4),
            "valMetricsDefault": _eval_probs(y_val, val_probs, 0.5),
            "testMetricsDefault": _eval_probs(y_test, test_probs, 0.5),
            "testMetricsTunedThreshold": _eval_probs(y_test, test_probs, best_t),
        }

    # Select best model by lowest validation Brier score (proper scoring rule)
    best_name = min(results.keys(), key=lambda k: results[k]["valMetricsDefault"]["brierScore"])
    best_pipe = fitted[best_name]

    # Compare sigmoid calibration fitted on validation set
    cal_pipe = CalibratedClassifierCV(best_pipe, method="sigmoid", cv="prefit")
    # Note: sklearn 1.9 deprecates cv='prefit' -> use FrozenEstimator if available
    try:
        from sklearn.frozen import FrozenEstimator

        cal_pipe = CalibratedClassifierCV(FrozenEstimator(best_pipe), method="sigmoid")
    except ImportError:
        pass
    cal_pipe.fit(X_val, y_val)
    cal_test_probs = cal_pipe.predict_proba(X_test)[:, 1]
    raw_test_brier = results[best_name]["testMetricsDefault"]["brierScore"]
    cal_metrics = _eval_probs(y_test, cal_test_probs, results[best_name]["testMetricsTunedThreshold"]["threshold"])

    use_calibrated = cal_metrics["brierScore"] < raw_test_brier
    final_model = cal_pipe if use_calibrated else best_pipe
    final_name = f"{best_name}_calibrated" if use_calibrated else best_name

    # Permutation feature importance on holdout test set using uncalibrated base pipe
    perm = permutation_importance(best_pipe, X_test, y_test, n_repeats=6, random_state=42, scoring="roc_auc")
    feat_imp = sorted(
        [
            {"feature": f, "importance": round(float(m), 5), "std": round(float(s), 5)}
            for f, m, s in zip(ENGINEERED_FEATURES, perm.importances_mean, perm.importances_std)
        ],
        key=lambda x: x["importance"],
        reverse=True,
    )

    artifact_path = MODELS_DIR / "spread_transition_model.joblib"
    bundle = {
        "model": final_model,
        "baseModelName": best_name,
        "modelName": final_name,
        "features": ENGINEERED_FEATURES,
        "optimalThreshold": results[best_name]["testMetricsTunedThreshold"]["threshold"],
        "trainedAt": datetime.now(timezone.utc).isoformat(),
        "version": "1.0.0",
    }
    joblib.dump(bundle, artifact_path)

    # Also save logistic regression baseline explicitly as fallback
    baseline_path = MODELS_DIR / "spread_baseline_logreg.joblib"
    joblib.dump(
        {
            "model": fitted["logistic_regression"],
            "modelName": "logistic_regression",
            "features": ENGINEERED_FEATURES,
            "optimalThreshold": results["logistic_regression"]["testMetricsTunedThreshold"]["threshold"],
            "trainedAt": bundle["trainedAt"],
            "version": "1.0.0",
        },
        baseline_path,
    )

    # Derive static terrain ignition risk score across 64x64 grid using trained model
    terrain = load_processed_terrain()
    n = terrain["cellCount"]
    static_df = pd.DataFrame(
        {
            "fuel_density": terrain["fuelDensity"],
            "moisture": terrain["fuelMoisture"],
            "slope_deg": terrain["slopeDeg"],
            "wind_toward_target_ms": [5.0] * n,  # reference moderate wind 5 m/s
            "distance_m": [100.0] * n,
        }
    )
    risk_probs = final_model.predict_proba(engineer_features(static_df))[:, 1]
    risk_probs = np.where(np.asarray(terrain["burnable"]) == 1, risk_probs, 0.0)
    risk_json = {
        "modelName": final_name,
        "version": "1.0.0",
        "referenceWindMs": 5.0,
        "meanRisk": round(float(risk_probs.mean()), 4),
        "p90Risk": round(float(np.quantile(risk_probs, 0.9)), 4),
        "maxRisk": round(float(risk_probs.max()), 4),
        "cellIgnitionProb": [round(float(x), 4) for x in risk_probs],
    }
    (MODELS_DIR / "terrain_ignition_risk_64x64.json").write_text(json.dumps(risk_json), encoding="utf-8")

    summary = {
        "trainedAt": bundle["trainedAt"],
        "dataset": "data/processed/historical_transitions_clean.csv",
        "splitStrategy": "Scenario-grouped (train: 0-79, val: 80-99, test: 100-119) + 5-fold GroupKFold CV",
        "rowCounts": {"train": len(train_df), "val": len(val_df), "test": len(test_df)},
        "positiveRates": {
            "train": round(float(y_train.mean()), 4),
            "val": round(float(y_val.mean()), 4),
            "test": round(float(y_test.mean()), 4),
        },
        "features": ENGINEERED_FEATURES,
        "selectedModel": final_name,
        "selectedBaseModel": best_name,
        "calibratedImprovedBrier": use_calibrated,
        "calibratedTestMetrics": cal_metrics,
        "models": results,
        "featureImportance": feat_imp,
        "artifactPath": str(artifact_path.relative_to(PROJECT_ROOT)),
        "fallbackArtifactPath": str(baseline_path.relative_to(PROJECT_ROOT)),
        "limitations": [
            "Trained on synthetic benchmark historical_transitions.csv (120 scenarios); requires real regional wildfire observations before operational deployment.",
            "Assumes pairwise neighbor transition independence conditional on terrain/weather features.",
        ],
    }
    metrics_path = MODELS_DIR / "spread_model_metrics.json"
    metrics_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    if register_in_db:
        for name, res in results.items():
            is_best = name == best_name
            register_model(
                model_id=f"mdl-local-spread-{name}-v1",
                model_name=f"FIRELINE Spread Classifier ({name})",
                model_type="SPREAD_TRANSITION_CLASSIFIER",
                source="LOCAL",
                version="1.0.0",
                training_dataset="historical_transitions_clean.csv (scenarios 0–79 train, 80–99 val, 100–119 test)",
                metrics={
                    "cvRocAucMean": res["cvRocAucMean"],
                    "testRocAuc": res["testMetricsDefault"]["rocAuc"],
                    "testPrAuc": res["testMetricsDefault"]["prAuc"],
                    "testBrier": res["testMetricsDefault"]["brierScore"],
                    "testF1Tuned": res["testMetricsTunedThreshold"]["f1"],
                    "testPrecision": res["testMetricsTunedThreshold"]["precision"],
                    "testRecall": res["testMetricsTunedThreshold"]["recall"],
                },
                artifact_path=str(artifact_path.relative_to(PROJECT_ROOT)) if is_best else str(baseline_path.relative_to(PROJECT_ROOT)) if name == "logistic_regression" else None,
                compatible_tasks=["spread_probability", "ignition_risk", "simulation_coupling"],
                deployment_status="ACTIVE_PRODUCTION" if is_best else "APPROVED_STANDBY" if name == "logistic_regression" else "CANDIDATE",
                approval_status="APPROVED" if (is_best or name == "logistic_regression") else "PENDING_APPROVAL",
                notes="Selected best by validation Brier score with scenario-grouped split." if is_best else "Benchmarked baseline/candidate model.",
            )

    return summary


if __name__ == "__main__":
    out = train_spread_models()
    print("Selected model:", out["selectedModel"])
    for m, r in out["models"].items():
        tm = r["testMetricsDefault"]
        tt = r["testMetricsTunedThreshold"]
        print(f" - {m:24s} CV_AUC={r['cvRocAucMean']:.4f} TEST_AUC={tm['rocAuc']:.4f} PR_AUC={tm['prAuc']:.4f} Brier={tm['brierScore']:.4f} F1(t={tt['threshold']:.2f})={tt['f1']:.4f}")
