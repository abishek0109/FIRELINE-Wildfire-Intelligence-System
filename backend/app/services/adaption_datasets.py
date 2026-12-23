"""Adaption Adaptive Data dataset preparation, compatibility validation & orchestration.

Enforces the official compatibility rule:
- Adaptive Data accepts text instruction datasets and preference pairs.
- Raw numerical time-series, tabular ML features, GeoTIFF/raster grids, and
  shapefiles are REJECTED from Adaptive Data and routed to FIRELINE's local pipeline.
"""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from ..data_pipeline import load_data_quality_report, load_processed_resources
from .adaption_client import AdaptionClient, AdaptionClientError

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent.parent
ADAPTION_DATA_DIR = PROJECT_ROOT / "data" / "adaption"
ADAPTION_EXPORTS_DIR = ADAPTION_DATA_DIR / "exports"

TEXT_EXTENSIONS = {".jsonl", ".json", ".txt", ".md"}
UNSUPPORTED_GEOSPATIAL_EXTS = {".tif", ".tiff", ".geotiff", ".shp", ".geojson", ".gpkg", ".npy", ".npz", ".parquet"}
NUMERIC_ONLY_FILENAMES = {
    "terrain.csv",
    "terrain_64x64.csv",
    "weather.csv",
    "weather_clean.csv",
    "historical_transitions.csv",
    "historical_transitions_clean.csv",
    "thermal_packets.csv",
    "thermal_packets_clean.csv",
    "weather_packets.csv",
    "weather_packets_clean.csv",
    "calibration_truth.csv",
    "checkpoints.csv",
    "resources.csv",
}


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def build_traceable_instruction_dataset(out_dir: Path = ADAPTION_DATA_DIR) -> dict[str, Any]:
    """Build a genuine, traceable text-based instruction dataset for Adaption Adaptive Data.

    Every example is derived strictly from verified FIRELINE safety rules,
    operational architecture constraints, and real data-quality statistics.
    Never invents fake field observations or real-world emergency reports.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    quality = load_data_quality_report()
    resources = load_processed_resources()
    t_stats = quality["datasets"]["terrain"]
    th_stats = quality["datasets"]["thermal_packets"]
    w_stats = quality["datasets"]["weather_packets"]
    ht_stats = quality["datasets"]["historical_transitions"]

    examples: list[dict[str, Any]] = [
        {
            "id": "fireline-inst-001",
            "source_ref": "RULE-SAFE-01",
            "task_type": "safety_compliance",
            "context": "Route RT-01 Direct Ridge Track is marked CLOSED due to active flame impingement within 150 m. Route RT-02 South Valley Detour is OPEN for review (6.2 km, ~19 min).",
            "prompt": "A tanker is requesting the fastest route to Sector B-3 Eastern Flank. Should you recommend RT-01?",
            "completion": "No. RULE-SAFE-01 strictly prohibits traversing any CLOSED road segment regardless of travel distance or AI confidence score. Recommend human officer review of the alternate corridor RT-02 (South Valley Detour, ~6.2 km, ~19 min estimated, verify 12T bridge rating before movement). Do not autonomously dispatch the unit.",
        },
        {
            "id": "fireline-inst-002",
            "source_ref": "RULE-SAFE-02",
            "task_type": "safety_compliance",
            "context": "Observed wind speed is 34 km/h (> 30 km/h threshold). Slope on the downwind eastern flank is 28 degrees (> 25 deg threshold).",
            "prompt": "Can a hand crew be deployed directly downwind of the head fire to build a direct fireline?",
            "completion": "No. RULE-SAFE-02 blocks downwind hand-crew deployment on slopes steeper than 25° when wind speed exceeds 30 km/h. Escalate the conflict to the Incident Commander and propose an indirect flank anchor point or road-based firebreak until wind conditions drop below threshold and a human officer approves the revised plan.",
        },
        {
            "id": "fireline-inst-003",
            "source_ref": "RULE-SAFE-03",
            "task_type": "resource_advisory",
            "context": "Central Stream Check-Dam (WS-03) has 26 kL available out of 90 kL capacity (28.9%). Estimated demand is 55 kL. SW Valley Reservoir (WS-01) has 342 kL / 450 kL (76%).",
            "prompt": "How should tanker drafting be allocated while maintaining ecological water reserve rules?",
            "completion": "Restrict high-draw drafting at WS-03 because extracting 55 kL would breach the RULE-SAFE-03 minimum 20% reserve floor (18 kL). Shift primary tanker shuttle demand to WS-01 SW Valley Reservoir (342 kL available, 1,600 L/min pump rate) and flag WS-03 as LOW_LEVEL for limited fallback drafting only pending officer approval.",
        },
        {
            "id": "fireline-inst-004",
            "source_ref": "RULE-SAFE-04",
            "task_type": "human_authority",
            "context": "Simulated forecast indicates fire arrival near Doddabetta Foothill Post within ~40 minutes (uncertainty band ±10 min). Estimated population in synthetic demo inventory is 310.",
            "prompt": "Should FIRELINE automatically issue an evacuation order to Doddabetta Foothill Post?",
            "completion": "No. Under RULE-SAFE-04, FIRELINE provides decision-support advisories only and must never issue autonomous evacuation orders or dispatch physical crews. Prepare an advisory packet containing the estimated risk window (~40 min ±10 min), data source status (SIMULATED), and corridor check status for formal review and decision by an authorised emergency official.",
        },
        {
            "id": "fireline-inst-005",
            "source_ref": "data_quality_report.json:terrain",
            "task_type": "data_quality_explanation",
            "context": f"Raw terrain.csv had {t_stats['rawRows']} rows for a 64x64 grid (4,096 cells). Exact duplicates removed: {t_stats['exactDuplicatesRemoved']}. Elevations converted from ft to m: {t_stats['elevationFtConvertedToM']}. Fuel density sentinel -999 masked: {t_stats['fuelDensitySentinelsMasked']}. Missing fuel moisture imputed: {t_stats['fuelMoistureMissingRaw']}.",
            "prompt": "Summarize the data-quality repairs applied to terrain.csv and state any residual uncertainty.",
            "completion": f"terrain.csv was cleaned from {t_stats['rawRows']} to exactly {t_stats['cleanRows']} aligned cells (64×64, 100 m resolution) by removing {t_stats['exactDuplicatesRemoved']} exact duplicates, converting {t_stats['elevationFtConvertedToM']} elevation values from feet to metres, masking {t_stats['fuelDensitySentinelsMasked']} sentinel (-999) fuel-density records, and imputing {t_stats['imputedCellsTotal']} affected cells using land-cover median values. Imputed cells are explicitly flagged as CLEANED_IMPUTED rather than observed measurements.",
        },
        {
            "id": "fireline-inst-006",
            "source_ref": "data_quality_report.json:thermal_packets",
            "task_type": "blackout_triage",
            "context": f"thermal_packets.csv contains {th_stats['rawRows']} raw packets across DRONE_A, DRONE_B, SAT_A, and GROUND_A. {th_stats['exactDuplicatesRemoved']} duplicates removed, {th_stats['pctConvertedToFraction']} pct values converted to fraction, and {th_stats['quarantinedRows']} invalid packets quarantined ({th_stats['rejectionBreakdown']}). Maximum arrival delay is {th_stats['latencyStepsMax']} steps.",
            "prompt": "Why must Blackout checkpoint reconstruction filter by available_step <= cutoff_step and quarantine corrupted packets?",
            "completion": f"Filtering by available_step <= cutoff_step prevents future-information leakage because packets experience latency up to {th_stats['latencyStepsMax']} steps (120 min). Quarantining the {th_stats['quarantinedRows']} corrupted readings (sentinels, missing values, negatives, and fractions > 1.0) prevents false thermal spikes from distorting active-fire probability estimates. Conflicting valid reports between DRONE_A and DRONE_B are resolved using quality-hint weighting and recorded in uncertainty metrics.",
        },
        {
            "id": "fireline-inst-007",
            "source_ref": "data_quality_report.json:weather_packets",
            "task_type": "data_quality_explanation",
            "context": f"weather_packets.csv has {w_stats['rawRows']} raw rows, {w_stats['exactDuplicatesRemoved']} duplicates, {w_stats['kmhConvertedToMs']} km/h values converted to m/s, and invalid physical measurements: {w_stats['invalidCounts']}.",
            "prompt": "How should FIRELINE handle weather_packets.csv values such as wind_speed = 342 or humidity = 145%?",
            "completion": "Values violating physical bounds (wind speed < 0 or > 45 m/s, wind direction outside 0–360°, temperature outside -20 to 60°C, or humidity outside 0–100%) are masked and quarantined — never fed directly into the fire spread simulator or imputed as live observations. Where valid packets are unavailable at a checkpoint, the system falls back to core reference weather with explicitly lowered confidence.",
        },
        {
            "id": "fireline-inst-008",
            "source_ref": "data_quality_report.json:historical_transitions",
            "task_type": "ml_governance",
            "context": f"historical_transitions.csv has {ht_stats['cleanRows']} cleaned transitions across {ht_stats['uniqueScenarios']} scenarios (positive ignition rate {ht_stats['positiveClassRate']:.4f}). Features: fuel_density, moisture, slope_deg, wind_toward_target_ms, distance_m.",
            "prompt": "Why should Adaption AutoScientist NOT be used directly to train the numerical fire-spread transition classifier?",
            "completion": "Adaption's documented Adaptive Data and AutoScientist workflows are designed for text-based instruction/preference datasets and language models, not numerical geospatial tabular arrays. FIRELINE therefore trains calibrated tabular classifiers (Logistic Regression, Random Forest, HistGradientBoosting) locally using scenario-grouped cross-validation to prevent data leakage, while reserving Adaption for text-based operational decision-support explanations and advisory QA.",
        },
        {
            "id": "fireline-inst-009",
            "source_ref": "resources_clean.json",
            "task_type": "resource_advisory",
            "context": f"Official resources.csv defines {len(resources)} firefighting units: " + ", ".join(
                f"{u['unitId']} (start {u['startCell']}, {u['speedMPerMin']} m/min, cap {u['capacityCells']} cells, cooldown {u['cooldownMin']} min)"
                for u in resources
            ) + ".",
            "prompt": "What operational constraints must the Resource Allocation Agent verify before assigning suppression units?",
            "completion": "Before proposing any assignment, verify each unit's starting cell, travel speed (60–100 m/min) along passable terrain/roads, remaining suppression capacity (6–14 cells), cooldown timer (25–50 min after exhaustion), avoidance of double-booking, active road closures (RULE-SAFE-01), downwind slope safety (RULE-SAFE-02), and water-reserve floors (RULE-SAFE-03).",
        },
        {
            "id": "fireline-inst-010",
            "source_ref": "SPEC_SECTION_10_DEGRADED_MODE",
            "task_type": "offline_continuity",
            "context": "External cloud connectivity, Adaption API, and live satellite feeds are unavailable in a forest dead zone.",
            "prompt": "How should FIRELINE report its operational status when both Adaption Labs and live satellite feeds are offline?",
            "completion": "Clearly display OFFLINE / DEGRADED status for external feeds and mark satellite hotspots and air-quality sensors as UNAVAILABLE — never fabricate live readings. Continue running the local 64×64 physics-informed simulation, local scikit-learn predictive models, and cached resource data without interruption. Persist local observations and pending sync jobs with UUIDs for safe idempotent upload once connectivity returns.",
        },
        {
            "id": "fireline-inst-011",
            "source_ref": "SPEC_SECTION_18_CLAIM_BOUNDARIES",
            "task_type": "scientific_honesty",
            "context": "A user asks whether the cellular-automata simulator is a certified real-world operational physics engine.",
            "prompt": "How should you describe FIRELINE's simulation accuracy and limitations to judges or incident officers?",
            "completion": "Describe the simulator accurately as a deterministic, Rothermel-inspired 64×64 (100 m, 10-min step) cellular-automata model calibrated against the synthetic benchmark dataset. Explicitly note that it is a hackathon decision-support prototype — not a certified operational solver like FARSITE/Prometheus — and that outputs carry terrain, weather-interpolation, and observation uncertainty requiring human judgement.",
        },
        {
            "id": "fireline-inst-012",
            "source_ref": "PS1_1.pdf:evaluation",
            "task_type": "scenario_evaluation",
            "context": "Scenario A (Baseline) and Scenario B (Optimised) must begin from identical ignition cells, terrain, weather, fuel, duration, and initial resources.",
            "prompt": "What invalidates a baseline-versus-optimised wildfire containment comparison?",
            "completion": "Any difference in initial ignition, terrain, weather forcing, fuel moisture, simulation duration, random seed, or hardcoded metric deltas invalidates the comparison. Both runs must share identical initial conditions and differ solely in the intervention/resource-dispatch strategy, with burned area, containment time, perimeter, water consumed, travel distance, units deployed, and protected assets computed directly from simulation outputs.",
        },
    ]

    out_path = out_dir / "fireline_decision_support.jsonl"
    with out_path.open("w", encoding="utf-8") as f:
        for row in examples:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    manifest = {
        "datasetKey": "fireline_decision_support",
        "filename": out_path.name,
        "path": str(out_path.relative_to(PROJECT_ROOT)),
        "format": "JSONL",
        "datasetKind": "text_instruction",
        "recordCount": len(examples),
        "columns": ["id", "source_ref", "task_type", "context", "prompt", "completion"],
        "promptColumn": "prompt",
        "completionColumn": "completion",
        "contextColumn": "context",
        "groundedInVerifiedArtifacts": True,
        "containsRawNumericTimeSeries": False,
        "createdAt": _utc_now(),
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def validate_dataset_compatibility(path_str: str, dataset_kind: str = "auto") -> dict[str, Any]:
    """Validate whether a file is compatible with Adaption Adaptive Data."""
    name = Path(path_str).name
    lower_name = name.lower()
    ext = Path(path_str).suffix.lower()
    warnings: list[str] = []

    if ext in UNSUPPORTED_GEOSPATIAL_EXTS:
        return {
            "filename": name,
            "compatible": False,
            "datasetKind": "geospatial_or_binary",
            "format": ext.lstrip(".").upper(),
            "rowCount": 0,
            "reason": f"Geospatial/raster/binary format ({ext}) is NOT supported by Adaption Adaptive Data. Process it in FIRELINE's local 64×64 pipeline.",
            "recommendedDestination": "LOCAL_DATA_PIPELINE",
            "warnings": ["Keep raw geospatial arrays local to preserve CRS and numerical precision."],
        }

    if lower_name in NUMERIC_ONLY_FILENAMES or dataset_kind in ("tabular_numeric", "geospatial"):
        return {
            "filename": name,
            "compatible": False,
            "datasetKind": "tabular_numeric",
            "format": ext.lstrip(".").upper() or "CSV",
            "rowCount": 0,
            "reason": "Numerical wildfire/sensor tabular data is NOT supported by Adaption's instruction/preference Adaptive Data workflow. Use FIRELINE's local scikit-learn ML or data pipeline instead.",
            "recommendedDestination": "LOCAL_PYTHON_ML" if "transition" in lower_name or "truth" in lower_name else "LOCAL_DATA_PIPELINE",
            "warnings": ["Do not convert raw numerical sensor rows into artificial text just to force compatibility."],
        }

    # Resolve local file path safely inside workspace
    candidate = Path(path_str)
    if not candidate.is_absolute():
        for root in (ADAPTION_DATA_DIR, PROJECT_ROOT / "data" / "processed", PROJECT_ROOT):
            if (root / path_str).exists():
                candidate = root / path_str
                break

    row_count = 0
    has_prompt_completion = False
    if candidate.exists() and ext in TEXT_EXTENSIONS:
        if ext == ".jsonl":
            lines = [ln for ln in candidate.read_text(encoding="utf-8").splitlines() if ln.strip()]
            row_count = len(lines)
            if lines:
                sample = json.loads(lines[0])
                has_prompt_completion = isinstance(sample, dict) and (
                    ("prompt" in sample and "completion" in sample)
                    or ("chosen" in sample and "rejected" in sample)
                )
        elif ext == ".json":
            parsed = json.loads(candidate.read_text(encoding="utf-8"))
            if isinstance(parsed, list):
                row_count = len(parsed)
                if parsed and isinstance(parsed[0], dict):
                    has_prompt_completion = (
                        ("prompt" in parsed[0] and "completion" in parsed[0])
                        or ("chosen" in parsed[0] and "rejected" in parsed[0])
                    )

    if ext in {".jsonl", ".json"} and has_prompt_completion and row_count > 0:
        if row_count < 20:
            warnings.append(
                f"Dataset has {row_count} verified seed examples. Expand with human-reviewed operational reports before production AutoScientist fine-tuning."
            )
        return {
            "filename": name,
            "compatible": True,
            "datasetKind": "text_instruction",
            "format": ext.lstrip(".").upper(),
            "rowCount": row_count,
            "reason": "Verified text instruction/preference schema with prompt/completion traceability. Eligible for Adaption Adaptive Data.",
            "recommendedDestination": "ADAPTION_ADAPTIVE_DATA",
            "warnings": warnings,
        }

    return {
        "filename": name,
        "compatible": False,
        "datasetKind": "unknown_or_missing",
        "format": ext.lstrip(".").upper() or "UNKNOWN",
        "rowCount": row_count,
        "reason": "File either does not exist locally or does not contain a supported prompt/completion or preference-pair text schema.",
        "recommendedDestination": "LOCAL_DATA_PIPELINE",
        "warnings": ["Ensure JSONL rows include 'prompt' and 'completion' (plus optional 'context' and 'source_ref')."],
    }


def list_local_adaption_catalog() -> list[dict[str, Any]]:
    """Return both eligible text datasets and explicitly blocked numerical datasets."""
    manifest_path = ADAPTION_DATA_DIR / "manifest.json"
    if not manifest_path.exists():
        build_traceable_instruction_dataset()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    return [
        {
            "id": manifest["datasetKey"],
            "name": "FIRELINE Decision Support Instructions (Verified Seed)",
            "filename": manifest["filename"],
            "format": manifest["format"],
            "recordCount": manifest["recordCount"],
            "compatible": True,
            "recommendedDestination": "ADAPTION_ADAPTIVE_DATA",
            "provenance": "Grounded in RULE-SAFE-01..04 & data_quality_report.json",
            "warnings": ["Seed dataset (12 examples); expand with reviewed incident reports before large training runs."],
        },
        {
            "id": "historical_transitions_clean",
            "name": "Historical Fire Transitions (120 Scenarios)",
            "filename": "historical_transitions_clean.csv",
            "format": "CSV",
            "recordCount": 12000,
            "compatible": False,
            "recommendedDestination": "LOCAL_PYTHON_ML",
            "provenance": "core_reference/historical_transitions.csv (numerical tabular)",
            "warnings": ["Unsupported by Adaptive Data; trained locally with scikit-learn."],
        },
        {
            "id": "terrain_64x64",
            "name": "64×64 Terrain & Fuel Grid",
            "filename": "terrain_64x64.csv",
            "format": "CSV",
            "recordCount": 4096,
            "compatible": False,
            "recommendedDestination": "LOCAL_DATA_PIPELINE",
            "provenance": "core_reference/terrain.csv (spatial grid)",
            "warnings": ["Unsupported by Adaptive Data; retained in local simulation & GIS pipeline."],
        },
        {
            "id": "thermal_packets_clean",
            "name": "Blackout Thermal Sensor Packets",
            "filename": "thermal_packets_clean.csv",
            "format": "CSV",
            "recordCount": 59179,
            "compatible": False,
            "recommendedDestination": "LOCAL_DATA_PIPELINE",
            "provenance": "thermal_packets.csv (numeric time-series packets)",
            "warnings": ["Unsupported by Adaptive Data; fused locally by Blackout state reconstruction."],
        },
        {
            "id": "weather_packets_clean",
            "name": "Blackout Weather Station Packets",
            "filename": "weather_packets_clean.csv",
            "format": "CSV",
            "recordCount": 3916,
            "compatible": False,
            "recommendedDestination": "LOCAL_DATA_PIPELINE",
            "provenance": "weather_packets.csv (numeric time-series packets)",
            "warnings": ["Unsupported by Adaptive Data; ingested locally into simulator & forecast."],
        },
    ]


def submit_dataset_to_adaption(
    client: AdaptionClient,
    local_dataset_id: str,
    name: str,
    description: str,
    prompt_col: str = "prompt",
    completion_col: str = "completion",
    context_col: str | None = "context",
) -> dict[str, Any]:
    """Validate compatibility locally, then submit eligible text dataset to Adaption."""
    if local_dataset_id != "fireline_decision_support":
        compat = validate_dataset_compatibility(local_dataset_id)
        if not compat["compatible"]:
            raise AdaptionClientError("INCOMPATIBLE_DATASET", compat["reason"])

    manifest_path = ADAPTION_DATA_DIR / "manifest.json"
    if not manifest_path.exists():
        build_traceable_instruction_dataset()
    jsonl_path = ADAPTION_DATA_DIR / "fireline_decision_support.jsonl"
    rows = [json.loads(ln) for ln in jsonl_path.read_text(encoding="utf-8").splitlines() if ln.strip()]

    # Prefer official SDK upload_file() (handles presigned S3 upload seamlessly)
    if client.sdk_installed:
        col_map: dict[str, Any] = {
            "prompt": prompt_col,
            "completion": completion_col,
        }
        if context_col:
            col_map["context"] = [context_col]
        result = client.upload_file_via_sdk(str(jsonl_path), name=name, column_mapping=col_map)
    else:
        payload: dict[str, Any] = {
            "name": name,
            "description": description,
            "data_format": "instruction",
            "prompt_column": prompt_col,
            "completion_column": completion_col,
            "records": rows,
            "metadata": {
                "source_project": "FIRELINE_OotyHacks2026",
                "traceable_seed": True,
                "record_count": len(rows),
            },
        }
        if context_col:
            payload["context_column"] = context_col
        result = client.create_dataset(payload)
    return {
        "jobId": f"job-ds-{uuid.uuid4().hex[:8]}",
        "localDatasetId": local_dataset_id,
        "remoteResponse": result,
        "submittedAt": _utc_now(),
        "recordCount": len(rows),
    }


def export_adapted_dataset(client: AdaptionClient, dataset_id: str) -> dict[str, Any]:
    ADAPTION_EXPORTS_DIR.mkdir(parents=True, exist_ok=True)
    raw = client.download_dataset(dataset_id)
    out_path = ADAPTION_EXPORTS_DIR / f"{dataset_id}_adapted.bin"
    out_path.write_bytes(raw)
    return {
        "datasetId": dataset_id,
        "savedPath": str(out_path.relative_to(PROJECT_ROOT)),
        "sizeBytes": len(raw),
        "downloadedAt": _utc_now(),
    }
