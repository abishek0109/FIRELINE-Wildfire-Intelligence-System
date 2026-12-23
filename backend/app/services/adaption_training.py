"""Adaption AutoScientist training & artifact download orchestration."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .adaption_client import AdaptionClient, AdaptionClientError

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent.parent
ADAPTION_MODELS_DIR = PROJECT_ROOT / "backend" / "models" / "adaption"


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def list_supported_models(client: AdaptionClient) -> Any:
    return client.list_base_models()


def get_hyperparam_recommendations(client: AdaptionClient, dataset_id: str, base_model: str) -> Any:
    return client.recommend_hyperparams({"dataset_id": dataset_id, "model": base_model})


def launch_training_experiment(
    client: AdaptionClient,
    *,
    dataset_id: str,
    base_model: str,
    experiment_name: str,
    objective: str,
    evaluation_criteria: list[str],
    hyperparams: dict[str, Any],
    approved_by_user: bool,
) -> dict[str, Any]:
    """Launch an AutoScientist experiment ONLY after explicit user approval."""
    if not approved_by_user:
        raise AdaptionClientError(
            "APPROVAL_REQUIRED",
            "Explicit user approval (approvedByUser=true) is required before launching a billable AutoScientist training run.",
        )

    payload: dict[str, Any] = {
        "dataset_id": dataset_id,
        "model": base_model,
        "data_format": "instruction",
        "training_method": "instruction",
        "hyperparams": hyperparams or {},
    }
    remote = client.start_autoscientist(payload)
    return {
        "experiment": remote,
        "requestedAt": _utc_now(),
        "datasetId": dataset_id,
        "baseModel": base_model,
        "experimentName": experiment_name,
        "objective": objective,
        "evaluationCriteria": evaluation_criteria,
    }


def download_trained_artifact(client: AdaptionClient, experiment_id: str) -> dict[str, Any]:
    ADAPTION_MODELS_DIR.mkdir(parents=True, exist_ok=True)
    archive = client.download_experiment_artifact(experiment_id)
    out_path = ADAPTION_MODELS_DIR / f"{experiment_id}.tgz"
    out_path.write_bytes(archive)
    return {
        "experimentId": experiment_id,
        "artifactPath": str(out_path.relative_to(PROJECT_ROOT)),
        "sizeBytes": len(archive),
        "downloadedAt": _utc_now(),
    }
