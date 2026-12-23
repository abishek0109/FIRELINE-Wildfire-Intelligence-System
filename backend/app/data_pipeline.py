"""Reproducible data ingestion, cleaning, validation & 64x64 alignment pipeline.

Raw datasets under PS1_THE_BLACKOUT_Wind_Shift_Datasets/ are strictly immutable.
All cleaned, standardized, and derived outputs are written to data/processed/.
"""

from __future__ import annotations

import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

GRID_SIZE = 64
CELL_SIZE_M = 100.0
SIM_INTERVAL_MIN = 10
SENTINEL_VALUE = -999.0

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
RAW_DIR = PROJECT_ROOT / "PS1_THE_BLACKOUT_Wind_Shift_Datasets"
CORE_DIR = RAW_DIR / "core_reference"
PROCESSED_DIR = PROJECT_ROOT / "data" / "processed"
FRONTEND_DATA_DIR = PROJECT_ROOT / "frontend" / "src" / "data"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def cell_id_to_rc(cell_id: str) -> tuple[int, int]:
    idx = int(str(cell_id).strip().lstrip("Cc"))
    return divmod(idx, GRID_SIZE)


def rc_to_cell_id(row: int, col: int) -> str:
    return f"C{row * GRID_SIZE + col:04d}"


def circular_mean_deg(angles: pd.Series | np.ndarray) -> float:
    arr = np.asarray(angles, dtype=float)
    arr = arr[np.isfinite(arr)]
    if arr.size == 0:
        return 0.0
    rad = np.deg2rad(arr)
    mean_rad = math.atan2(float(np.mean(np.sin(rad))), float(np.mean(np.cos(rad))))
    return float((math.degrees(mean_rad) + 360.0) % 360.0)


def process_terrain(raw_path: Path, out_dir: Path) -> tuple[pd.DataFrame, dict[str, Any]]:
    raw = pd.read_csv(raw_path)
    raw_rows = len(raw)
    exact_dups = int(raw.duplicated().sum())
    df = raw.drop_duplicates().copy()

    # Standardize elevation unit: ft -> m
    unit_lower = df["elevation_unit"].astype(str).str.strip().str.lower()
    ft_mask = unit_lower == "ft"
    ft_converted = int(ft_mask.sum())
    df["elevation_m"] = np.where(ft_mask, df["elevation"] * 0.3048, df["elevation"])
    df["elevation_unit_std"] = "m"

    # Deduplicate any remaining cell_id collisions deterministically
    cell_id_dups = int(df.duplicated(subset=["cell_id"]).sum())
    df = df.drop_duplicates(subset=["cell_id"], keep="first").copy()

    # Detect sentinels / invalid ranges
    fd_sentinel = int((df["fuel_density"] == SENTINEL_VALUE).sum())
    fd_invalid = int(((df["fuel_density"] < 0) | (df["fuel_density"] > 1.0)).sum())
    df["fuel_density_clean"] = df["fuel_density"].where(
        (df["fuel_density"] >= 0.0) & (df["fuel_density"] <= 1.0), np.nan
    )
    df["fuel_density_imputed"] = df["fuel_density_clean"].isna()

    fm_missing_raw = int(df["fuel_moisture"].isna().sum())
    df["fuel_moisture_clean"] = df["fuel_moisture"].where(
        (df["fuel_moisture"] >= 0.0) & (df["fuel_moisture"] <= 1.0), np.nan
    )
    df["fuel_moisture_imputed"] = df["fuel_moisture_clean"].isna()

    # Land-cover median imputation (fallback: global median)
    global_fd_med = float(df["fuel_density_clean"].median())
    global_fm_med = float(df["fuel_moisture_clean"].median())
    df["fuel_density_clean"] = (
        df.groupby("land_cover")["fuel_density_clean"]
        .transform(lambda s: s.fillna(s.median() if s.notna().any() else global_fd_med))
        .fillna(global_fd_med)
    )
    df["fuel_moisture_clean"] = (
        df.groupby("land_cover")["fuel_moisture_clean"]
        .transform(lambda s: s.fillna(s.median() if s.notna().any() else global_fm_med))
        .fillna(global_fm_med)
    )

    # Spatial grid coordinates
    df["row"] = (df["y_m"] / CELL_SIZE_M).round().astype(int)
    df["col"] = (df["x_m"] / CELL_SIZE_M).round().astype(int)
    df["cell_idx"] = df["cell_id"].astype(str).str.lstrip("Cc").astype(int)
    df = df.sort_values("cell_idx").reset_index(drop=True)

    # Verify exact 64x64 alignment
    expected_cells = GRID_SIZE * GRID_SIZE
    row_match_idx = int(((df["cell_idx"] // GRID_SIZE) == df["row"]).sum())
    col_match_idx = int(((df["cell_idx"] % GRID_SIZE) == df["col"]).sum())

    # Build elevation matrix indexed by (row, col) for central-difference slope & aspect
    elev_grid = np.zeros((GRID_SIZE, GRID_SIZE), dtype=float)
    for r, c, e in zip(df["row"].to_numpy(), df["col"].to_numpy(), df["elevation_m"].to_numpy()):
        if 0 <= r < GRID_SIZE and 0 <= c < GRID_SIZE:
            elev_grid[r, c] = e

    # Central differences with edge clamping
    dzdx = np.zeros_like(elev_grid)
    dzdy = np.zeros_like(elev_grid)
    dzdx[:, 1:-1] = (elev_grid[:, 2:] - elev_grid[:, :-2]) / (2.0 * CELL_SIZE_M)
    dzdx[:, 0] = (elev_grid[:, 1] - elev_grid[:, 0]) / CELL_SIZE_M
    dzdx[:, -1] = (elev_grid[:, -1] - elev_grid[:, -2]) / CELL_SIZE_M
    dzdy[1:-1, :] = (elev_grid[2:, :] - elev_grid[:-2, :]) / (2.0 * CELL_SIZE_M)
    dzdy[0, :] = (elev_grid[1, :] - elev_grid[0, :]) / CELL_SIZE_M
    dzdy[-1, :] = (elev_grid[-1, :] - elev_grid[-2, :]) / CELL_SIZE_M

    slope_deg_grid = np.rad2deg(np.arctan(np.hypot(dzdx, dzdy)))
    aspect_deg_grid = (np.rad2deg(np.arctan2(dzdy, -dzdx)) + 360.0) % 360.0

    df["slope_deg"] = [round(float(slope_deg_grid[r, c]), 2) for r, c in zip(df["row"], df["col"])]
    df["aspect_deg"] = [round(float(aspect_deg_grid[r, c]), 1) for r, c in zip(df["row"], df["col"])]
    df["elevation_m"] = df["elevation_m"].round(2)
    df["fuel_density_clean"] = df["fuel_density_clean"].round(4)
    df["fuel_moisture_clean"] = df["fuel_moisture_clean"].round(4)
    df["burnable"] = ((df["land_cover"].astype(str).str.lower() != "rock") & (df["fuel_density_clean"] > 0.01)).astype(int)
    df["data_source"] = np.where(
        df["fuel_density_imputed"] | df["fuel_moisture_imputed"],
        "CLEANED_IMPUTED",
        "OBSERVED_REFERENCE",
    )

    out_cols = [
        "cell_id", "cell_idx", "row", "col", "x_m", "y_m",
        "elevation_m", "slope_deg", "aspect_deg", "land_cover",
        "fuel_density_clean", "fuel_moisture_clean", "burnable",
        "fuel_density_imputed", "fuel_moisture_imputed", "data_source",
    ]
    out_csv = out_dir / "terrain_64x64.csv"
    df[out_cols].to_csv(out_csv, index=False)

    # Compact array-oriented JSON for fast backend & offline frontend loading
    terrain_json = {
        "schemaVersion": "1.0",
        "source": str(raw_path.name),
        "gridSize": GRID_SIZE,
        "cellSizeM": int(CELL_SIZE_M),
        "crs": "LOCAL_CARTESIAN_METERS (no EPSG provided in raw benchmark)",
        "provenance": "PROCESSED_FROM_OFFICIAL_REFERENCE",
        "cellCount": len(df),
        "landCoverCounts": df["land_cover"].value_counts().to_dict(),
        "stats": {
            "elevationMinM": round(float(df["elevation_m"].min()), 2),
            "elevationMaxM": round(float(df["elevation_m"].max()), 2),
            "slopeMaxDeg": round(float(df["slope_deg"].max()), 2),
            "burnableCells": int(df["burnable"].sum()),
            "rockBarrierCells": int((df["burnable"] == 0).sum()),
            "fuelDensityMean": round(float(df["fuel_density_clean"].mean()), 4),
            "fuelMoistureMean": round(float(df["fuel_moisture_clean"].mean()), 4),
        },
        # Ordered strictly by cell_idx 0..4095
        "elevationM": df["elevation_m"].round(1).tolist(),
        "slopeDeg": df["slope_deg"].round(1).tolist(),
        "aspectDeg": df["aspect_deg"].round(0).astype(int).tolist(),
        "fuelDensity": df["fuel_density_clean"].round(3).tolist(),
        "fuelMoisture": df["fuel_moisture_clean"].round(3).tolist(),
        "landCover": df["land_cover"].astype(str).tolist(),
        "burnable": df["burnable"].tolist(),
        "imputedMask": (df["fuel_density_imputed"] | df["fuel_moisture_imputed"]).astype(int).tolist(),
    }
    out_json = out_dir / "terrain_64x64.json"
    out_json.write_text(json.dumps(terrain_json), encoding="utf-8")

    # Compact frontend bundle (same schema, omits redundant nulls)
    if FRONTEND_DATA_DIR.exists():
        (FRONTEND_DATA_DIR / "processedTerrain.json").write_text(
            json.dumps(terrain_json, separators=(",", ":")), encoding="utf-8"
        )

    report = {
        "file": str(raw_path.relative_to(PROJECT_ROOT)),
        "sha256": sha256_file(raw_path),
        "rawRows": raw_rows,
        "cleanRows": len(df),
        "expectedCells": expected_cells,
        "complete64x64Grid": len(df) == expected_cells and row_match_idx == expected_cells and col_match_idx == expected_cells,
        "exactDuplicatesRemoved": exact_dups,
        "cellIdDuplicatesRemoved": cell_id_dups,
        "elevationFtConvertedToM": ft_converted,
        "fuelDensitySentinelsMasked": fd_sentinel,
        "fuelDensityInvalidMasked": fd_invalid,
        "fuelMoistureMissingRaw": fm_missing_raw,
        "imputationMethod": "land_cover median (fallback: global median)",
        "imputedCellsTotal": int((df["fuel_density_imputed"] | df["fuel_moisture_imputed"]).sum()),
        "burnableCells": int(df["burnable"].sum()),
        "outputCsv": str(out_csv.relative_to(PROJECT_ROOT)),
        "outputJson": str(out_json.relative_to(PROJECT_ROOT)),
    }
    return df[out_cols], report


def process_weather(raw_path: Path, out_dir: Path) -> tuple[pd.DataFrame, dict[str, Any]]:
    raw = pd.read_csv(raw_path)
    raw_rows = len(raw)
    exact_dups = int(raw.duplicated().sum())
    df = raw.drop_duplicates().copy()

    unit_lower = df["speed_unit"].astype(str).str.strip().str.lower()
    kmh_mask = unit_lower == "km/h"
    kmh_converted = int(kmh_mask.sum())
    df["wind_speed_ms"] = np.where(kmh_mask, df["wind_speed"] / 3.6, df["wind_speed"])
    df["speed_unit_std"] = "m/s"

    # Physical bounds check
    df["wind_speed_ms"] = df["wind_speed_ms"].where((df["wind_speed_ms"] >= 0.0) & (df["wind_speed_ms"] <= 50.0), np.nan)
    missing_ws = int(df["wind_speed_ms"].isna().sum())
    df["wind_speed_imputed"] = df["wind_speed_ms"].isna()
    global_ws_med = float(df["wind_speed_ms"].median())
    df["wind_speed_ms"] = (
        df.groupby("hour")["wind_speed_ms"]
        .transform(lambda s: s.fillna(s.median() if s.notna().any() else global_ws_med))
        .fillna(global_ws_med)
    )

    df["wind_from_deg"] = df["wind_from_deg"].where((df["wind_from_deg"] >= 0.0) & (df["wind_from_deg"] <= 360.0), np.nan)
    df["humidity_pct"] = df["humidity_pct"].where((df["humidity_pct"] >= 0.0) & (df["humidity_pct"] <= 100.0), np.nan)
    df["temp_c"] = df["temp_c"].where((df["temp_c"] >= -20.0) & (df["temp_c"] <= 60.0), np.nan)
    # Meteorological convention: wind_from_deg is origin; blowing-toward direction is +180 deg
    df["wind_to_deg"] = (df["wind_from_deg"] + 180.0) % 360.0

    out_csv = out_dir / "weather_clean.csv"
    df.to_csv(out_csv, index=False)

    hourly = []
    for hour, grp in df.groupby("hour"):
        hourly.append(
            {
                "hour": int(hour),
                "stationCount": int(grp["station_id"].nunique()),
                "windSpeedMsMean": round(float(grp["wind_speed_ms"].mean()), 3),
                "windSpeedMsStd": round(float(grp["wind_speed_ms"].std(ddof=0)), 3),
                "windFromDegMean": round(circular_mean_deg(grp["wind_from_deg"]), 1),
                "windToDegMean": round(circular_mean_deg(grp["wind_to_deg"]), 1),
                "tempCMean": round(float(grp["temp_c"].mean()), 2),
                "humidityPctMean": round(float(grp["humidity_pct"].mean()), 2),
            }
        )
    out_json = out_dir / "weather_hourly_summary.json"
    out_json.write_text(json.dumps({"hours": hourly, "source": raw_path.name}, indent=2), encoding="utf-8")

    report = {
        "file": str(raw_path.relative_to(PROJECT_ROOT)),
        "sha256": sha256_file(raw_path),
        "rawRows": raw_rows,
        "cleanRows": len(df),
        "exactDuplicatesRemoved": exact_dups,
        "kmhConvertedToMs": kmh_converted,
        "windSpeedMissingOrInvalidImputed": missing_ws,
        "imputationMethod": "hourly median (fallback: global median)",
        "uniqueStations": int(df["station_id"].nunique()),
        "hourRange": [int(df["hour"].min()), int(df["hour"].max())],
        "outputCsv": str(out_csv.relative_to(PROJECT_ROOT)),
        "outputJson": str(out_json.relative_to(PROJECT_ROOT)),
    }
    return df, report


def process_historical_transitions(raw_path: Path, out_dir: Path) -> tuple[pd.DataFrame, dict[str, Any]]:
    raw = pd.read_csv(raw_path)
    raw_rows = len(raw)
    exact_dups = int(raw.duplicated().sum())
    df = raw.drop_duplicates().copy()

    moisture_missing = int(df["moisture"].isna().sum())
    df["moisture_imputed"] = df["moisture"].isna().astype(int)
    # Note: ML training pipeline fits its own fold-internal imputer to prevent leakage.
    # For general EDA/export, retain raw NaN column alongside moisture_imputed_median.
    df["moisture_median_fill"] = df["moisture"].fillna(float(df["moisture"].median()))
    df["ignited_next_step"] = df["ignited_next_step"].astype(int)

    out_csv = out_dir / "historical_transitions_clean.csv"
    df.to_csv(out_csv, index=False)

    pos_rate = float(df["ignited_next_step"].mean())
    report = {
        "file": str(raw_path.relative_to(PROJECT_ROOT)),
        "sha256": sha256_file(raw_path),
        "rawRows": raw_rows,
        "cleanRows": len(df),
        "exactDuplicatesRemoved": exact_dups,
        "uniqueScenarios": int(df["scenario_id"].nunique()),
        "moistureMissingRaw": moisture_missing,
        "positiveClassCount": int(df["ignited_next_step"].sum()),
        "negativeClassCount": int((df["ignited_next_step"] == 0).sum()),
        "positiveClassRate": round(pos_rate, 4),
        "distanceValuesM": sorted([float(x) for x in df["distance_m"].unique()]),
        "outputCsv": str(out_csv.relative_to(PROJECT_ROOT)),
    }
    return df, report


def process_resources(raw_path: Path, out_dir: Path) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    df = pd.read_csv(raw_path)
    items: list[dict[str, Any]] = []
    for _, r in df.iterrows():
        rr, cc = cell_id_to_rc(str(r["start_cell"]))
        items.append(
            {
                "unitId": str(r["unit_id"]),
                "startCell": str(r["start_cell"]),
                "startRow": rr,
                "startCol": cc,
                "speedMPerMin": float(r["speed_m_per_min"]),
                "capacityCells": int(r["capacity_cells"]),
                "cooldownMin": int(r["cooldown_min"]),
                "dataStatus": "CACHED",
                "source": "core_reference/resources.csv",
            }
        )
    out_json = out_dir / "resources_clean.json"
    out_json.write_text(json.dumps({"units": items, "count": len(items)}, indent=2), encoding="utf-8")
    if FRONTEND_DATA_DIR.exists():
        (FRONTEND_DATA_DIR / "processedResources.json").write_text(
            json.dumps({"units": items, "count": len(items)}, indent=2), encoding="utf-8"
        )
    report = {
        "file": str(raw_path.relative_to(PROJECT_ROOT)),
        "sha256": sha256_file(raw_path),
        "rawRows": len(df),
        "cleanRows": len(items),
        "exactDuplicatesRemoved": 0,
        "outputJson": str(out_json.relative_to(PROJECT_ROOT)),
    }
    return items, report


def process_thermal_packets(raw_path: Path, out_dir: Path) -> dict[str, Any]:
    raw = pd.read_csv(raw_path)
    raw_rows = len(raw)
    exact_dups = int(raw.duplicated().sum())
    df = raw.drop_duplicates().copy()
    packet_id_dups = int(df.duplicated(subset=["packet_id"]).sum())
    df = df.drop_duplicates(subset=["packet_id"], keep="first").copy()

    unit_lower = df["thermal_unit"].astype(str).str.strip().str.lower()
    pct_mask = unit_lower == "pct"
    pct_converted = int(pct_mask.sum())

    val_raw = df["thermal_value"]
    is_missing = val_raw.isna()
    is_sentinel = val_raw == SENTINEL_VALUE
    val_std = np.where(pct_mask, val_raw / 100.0, val_raw)
    df["thermal_fraction"] = val_std

    is_negative = (~is_missing) & (~is_sentinel) & (df["thermal_fraction"] < 0.0)
    is_above_one = (~is_missing) & (df["thermal_fraction"] > 1.0)

    reason = np.full(len(df), "VALID", dtype=object)
    reason[is_above_one.to_numpy()] = "OUT_OF_RANGE_GT_1"
    reason[is_negative.to_numpy()] = "NEGATIVE_VALUE"
    reason[is_sentinel.to_numpy()] = "SENTINEL_NEG999"
    reason[is_missing.to_numpy()] = "MISSING"

    df["rejection_reason"] = reason
    df["is_valid"] = (reason == "VALID").astype(int)
    df["latency_steps"] = (df["available_step"] - df["event_step"]).astype(int)
    df["thermal_fraction"] = df["thermal_fraction"].where(df["is_valid"] == 1, np.nan)

    # Sort deterministically by (scenario_id, available_step, event_step, packet_id)
    df = df.sort_values(["scenario_id", "available_step", "event_step", "packet_id"]).reset_index(drop=True)
    out_csv = out_dir / "thermal_packets_clean.csv"
    df.to_csv(out_csv, index=False)

    return {
        "file": str(raw_path.relative_to(PROJECT_ROOT)),
        "sha256": sha256_file(raw_path),
        "rawRows": raw_rows,
        "afterDedupRows": len(df),
        "validRows": int(df["is_valid"].sum()),
        "quarantinedRows": int((df["is_valid"] == 0).sum()),
        "exactDuplicatesRemoved": exact_dups,
        "packetIdDuplicatesRemoved": packet_id_dups,
        "pctConvertedToFraction": pct_converted,
        "rejectionBreakdown": pd.Series(reason).value_counts().to_dict(),
        "latencyStepsMax": int(df["latency_steps"].max()),
        "latencyStepsMean": round(float(df["latency_steps"].mean()), 2),
        "scenarios": df["scenario_id"].value_counts().to_dict(),
        "sources": df["source_id"].value_counts().to_dict(),
        "outputCsv": str(out_csv.relative_to(PROJECT_ROOT)),
    }


def process_weather_packets(raw_path: Path, out_dir: Path) -> dict[str, Any]:
    raw = pd.read_csv(raw_path)
    raw_rows = len(raw)
    exact_dups = int(raw.duplicated().sum())
    df = raw.drop_duplicates().copy()
    packet_id_dups = int(df.duplicated(subset=["packet_id"]).sum())
    df = df.drop_duplicates(subset=["packet_id"], keep="first").copy()

    unit_lower = df["speed_unit"].astype(str).str.strip().str.lower()
    kmh_mask = unit_lower == "km/h"
    kmh_converted = int(kmh_mask.sum())

    ws_ms = np.where(kmh_mask, df["wind_speed"] / 3.6, df["wind_speed"])
    df["wind_speed_ms"] = ws_ms
    df["wind_speed_valid"] = ((df["wind_speed_ms"] >= 0.0) & (df["wind_speed_ms"] <= 45.0)).astype(int)
    df["wind_dir_valid"] = ((df["wind_from_deg"] >= 0.0) & (df["wind_from_deg"] <= 360.0)).astype(int)
    df["temp_valid"] = ((df["temp_c"] >= -20.0) & (df["temp_c"] <= 60.0)).astype(int)
    df["humidity_valid"] = ((df["humidity_pct"] >= 0.0) & (df["humidity_pct"] <= 100.0)).astype(int)

    df["wind_speed_ms"] = df["wind_speed_ms"].where(df["wind_speed_valid"] == 1, np.nan)
    df["wind_from_deg_clean"] = df["wind_from_deg"].where(df["wind_dir_valid"] == 1, np.nan)
    df["wind_to_deg_clean"] = (df["wind_from_deg_clean"] + 180.0) % 360.0
    df["temp_c_clean"] = df["temp_c"].where(df["temp_valid"] == 1, np.nan)
    df["humidity_pct_clean"] = df["humidity_pct"].where(df["humidity_valid"] == 1, np.nan)
    df["latency_steps"] = (df["available_step"] - df["event_step"]).astype(int)

    df = df.sort_values(["scenario_id", "available_step", "event_step", "packet_id"]).reset_index(drop=True)
    out_csv = out_dir / "weather_packets_clean.csv"
    df.to_csv(out_csv, index=False)

    return {
        "file": str(raw_path.relative_to(PROJECT_ROOT)),
        "sha256": sha256_file(raw_path),
        "rawRows": raw_rows,
        "afterDedupRows": len(df),
        "exactDuplicatesRemoved": exact_dups,
        "packetIdDuplicatesRemoved": packet_id_dups,
        "kmhConvertedToMs": kmh_converted,
        "invalidCounts": {
            "wind_speed_ms": int((df["wind_speed_valid"] == 0).sum()),
            "wind_from_deg": int((df["wind_dir_valid"] == 0).sum()),
            "temp_c": int((df["temp_valid"] == 0).sum()),
            "humidity_pct": int((df["humidity_valid"] == 0).sum()),
        },
        "latencyStepsMax": int(df["latency_steps"].max()),
        "latencyStepsMean": round(float(df["latency_steps"].mean()), 2),
        "outputCsv": str(out_csv.relative_to(PROJECT_ROOT)),
    }


def run_full_pipeline(raw_dir: Path = RAW_DIR, out_dir: Path = PROCESSED_DIR) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    core_dir = raw_dir / "core_reference"

    _, terrain_rep = process_terrain(core_dir / "terrain.csv", out_dir)
    _, weather_rep = process_weather(core_dir / "weather.csv", out_dir)
    _, trans_rep = process_historical_transitions(core_dir / "historical_transitions.csv", out_dir)
    _, resources_rep = process_resources(core_dir / "resources.csv", out_dir)
    thermal_rep = process_thermal_packets(raw_dir / "thermal_packets.csv", out_dir)
    weather_pkt_rep = process_weather_packets(raw_dir / "weather_packets.csv", out_dir)

    report = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "pipelineVersion": "2.0.0",
        "gridSpec": {"size": GRID_SIZE, "cellSizeM": int(CELL_SIZE_M), "intervalMin": SIM_INTERVAL_MIN},
        "rawDirectoryImmutable": True,
        "datasets": {
            "terrain": terrain_rep,
            "weather": weather_rep,
            "historical_transitions": trans_rep,
            "resources": resources_rep,
            "thermal_packets": thermal_rep,
            "weather_packets": weather_pkt_rep,
        },
        "summary": {
            "totalDatasetsProcessed": 6,
            "totalExactDuplicatesRemoved": (
                terrain_rep["exactDuplicatesRemoved"]
                + weather_rep["exactDuplicatesRemoved"]
                + trans_rep["exactDuplicatesRemoved"]
                + thermal_rep["exactDuplicatesRemoved"]
                + weather_pkt_rep["exactDuplicatesRemoved"]
            ),
            "complete64x64Alignment": terrain_rep["complete64x64Grid"],
            "overallStatus": "VALIDATED_WITH_IMPUTATIONS",
        },
    }

    report_path = out_dir / "data_quality_report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def load_processed_terrain(out_dir: Path = PROCESSED_DIR) -> dict[str, Any]:
    path = out_dir / "terrain_64x64.json"
    if not path.exists():
        run_full_pipeline(out_dir=out_dir)
    return json.loads(path.read_text(encoding="utf-8"))


def load_processed_resources(out_dir: Path = PROCESSED_DIR) -> list[dict[str, Any]]:
    path = out_dir / "resources_clean.json"
    if not path.exists():
        run_full_pipeline(out_dir=out_dir)
    return json.loads(path.read_text(encoding="utf-8"))["units"]


def load_data_quality_report(out_dir: Path = PROCESSED_DIR) -> dict[str, Any]:
    path = out_dir / "data_quality_report.json"
    if not path.exists():
        return run_full_pipeline(out_dir=out_dir)
    return json.loads(path.read_text(encoding="utf-8"))


if __name__ == "__main__":
    rep = run_full_pipeline()
    print(json.dumps(rep["summary"], indent=2))
    for k, v in rep["datasets"].items():
        print(f" - {k}: raw={v.get('rawRows')} clean={v.get('cleanRows', v.get('validRows'))}")
