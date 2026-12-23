"""FastAPI router for Adaption Labs integration & Central Model Registry."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException

from ..schemas.adaption import (
    AdaptDatasetRequest,
    AutoScientistStartRequest,
    DatasetCompatibilityRequest,
    DatasetUploadRequest,
    ModelApprovalRequest,
    ModelRegisterRequest,
)
from ..services.adaption_client import AdaptionClient, AdaptionClientError
from ..services.adaption_datasets import (
    build_traceable_instruction_dataset,
    export_adapted_dataset,
    list_local_adaption_catalog,
    submit_dataset_to_adaption,
    validate_dataset_compatibility,
)
from ..services.adaption_models import (
    approve_model,
    count_queued_adaption_jobs,
    get_model,
    list_adaption_jobs,
    list_models,
    record_adaption_job,
    register_model,
)
from ..services.adaption_training import (
    download_trained_artifact,
    get_hyperparam_recommendations,
    launch_training_experiment,
    list_supported_models,
)

router = APIRouter(tags=["Adaption AI & Model Registry"])


def _get_client() -> AdaptionClient:
    return AdaptionClient()


def _handle_adaption_error(exc: AdaptionClientError, job_type: str | None = None, payload: dict[str, Any] | None = None) -> None:
    if exc.code in ("OFFLINE_DEGRADED", "CONFIGURATION_REQUIRED") and job_type:
        status = "QUEUED_OFFLINE" if exc.code == "OFFLINE_DEGRADED" else "PENDING_CONFIG"
        record_adaption_job(job_type, status, payload or {}, error_message=exc.message)
    status_code = 400 if exc.code in ("INCOMPATIBLE_DATASET", "APPROVAL_REQUIRED") else 503 if exc.code in ("CONFIGURATION_REQUIRED", "OFFLINE_DEGRADED") else 401 if exc.code == "INVALID_API_KEY" else 502
    raise HTTPException(status_code=status_code, detail={"code": exc.code, "message": exc.message})


@router.get("/api/adaption/status")
def adaption_status() -> dict[str, Any]:
    client = _get_client()
    return client.check_status(queued_jobs_count=count_queued_adaption_jobs())


@router.get("/api/adaption/datasets/catalog")
def adaption_dataset_catalog() -> dict[str, Any]:
    return {"items": list_local_adaption_catalog()}


@router.post("/api/adaption/datasets/build-seed")
def adaption_build_seed() -> dict[str, Any]:
    return build_traceable_instruction_dataset()


@router.post("/api/adaption/datasets/validate")
def adaption_validate_dataset(req: DatasetCompatibilityRequest) -> dict[str, Any]:
    return validate_dataset_compatibility(req.path, req.datasetKind)


@router.post("/api/adaption/datasets/upload")
def adaption_upload_dataset(req: DatasetUploadRequest) -> dict[str, Any]:
    client = _get_client()
    try:
        res = submit_dataset_to_adaption(
            client,
            req.localDatasetId,
            req.name,
            req.description,
            prompt_col=req.promptColumn,
            completion_col=req.completionColumn,
            context_col=req.contextColumn,
        )
        remote_id = (res.get("remoteResponse") or {}).get("dataset_id") or (res.get("remoteResponse") or {}).get("id")
        record_adaption_job("DATASET_UPLOAD", "SUBMITTED", res, dataset_id=remote_id)
        return res
    except AdaptionClientError as exc:
        _handle_adaption_error(exc, job_type="DATASET_UPLOAD", payload=req.model_dump())


@router.post("/api/adaption/datasets/adapt")
def adaption_adapt_dataset(req: AdaptDatasetRequest) -> dict[str, Any]:
    client = _get_client()
    try:
        res = client.adapt_dataset(
            req.datasetId,
            {
                "goal": req.goal,
                "remove_duplicates": req.removeDuplicates,
                "improve_quality": req.improveQuality,
                "mitigate_hallucination": req.mitigateHallucination,
            },
        )
        record_adaption_job("DATASET_ADAPT", "SUBMITTED", {"request": req.model_dump(), "response": res}, dataset_id=req.datasetId)
        return res
    except AdaptionClientError as exc:
        _handle_adaption_error(exc, job_type="DATASET_ADAPT", payload=req.model_dump())


@router.get("/api/adaption/datasets/remote")
def adaption_list_remote_datasets() -> dict[str, Any]:
    client = _get_client()
    try:
        return {"items": client.list_datasets()}
    except AdaptionClientError as exc:
        _handle_adaption_error(exc)


@router.get("/api/adaption/datasets/{dataset_id}/status")
def adaption_dataset_status(dataset_id: str) -> Any:
    client = _get_client()
    try:
        return client.get_dataset_status(dataset_id)
    except AdaptionClientError as exc:
        _handle_adaption_error(exc)


@router.get("/api/adaption/datasets/{dataset_id}/evaluation")
def adaption_dataset_evaluation(dataset_id: str) -> Any:
    client = _get_client()
    try:
        return client.get_dataset_evaluation(dataset_id)
    except AdaptionClientError as exc:
        _handle_adaption_error(exc)


@router.post("/api/adaption/datasets/{dataset_id}/download")
def adaption_dataset_download(dataset_id: str) -> Any:
    client = _get_client()
    try:
        return export_adapted_dataset(client, dataset_id)
    except AdaptionClientError as exc:
        _handle_adaption_error(exc)


@router.get("/api/adaption/autoscientist/models")
def adaption_base_models() -> Any:
    client = _get_client()
    try:
        return {"models": list_supported_models(client)}
    except AdaptionClientError as exc:
        _handle_adaption_error(exc)


@router.post("/api/adaption/autoscientist/recommend-hyperparams")
def adaption_recommend_hyperparams(payload: dict[str, Any]) -> Any:
    client = _get_client()
    ds_id = str(payload.get("datasetId", ""))
    base_model = str(payload.get("baseModel", ""))
    if not ds_id or not base_model:
        raise HTTPException(status_code=400, detail="datasetId and baseModel are required")
    try:
        return get_hyperparam_recommendations(client, ds_id, base_model)
    except AdaptionClientError as exc:
        _handle_adaption_error(exc)


@router.post("/api/adaption/autoscientist/experiments")
def adaption_start_experiment(req: AutoScientistStartRequest) -> Any:
    client = _get_client()
    try:
        res = launch_training_experiment(
            client,
            dataset_id=req.datasetId,
            base_model=req.baseModel,
            experiment_name=req.experimentName,
            objective=req.objective,
            evaluation_criteria=req.evaluationCriteria,
            hyperparams=req.hyperparams,
            approved_by_user=req.approvedByUser,
        )
        exp_id = (res.get("experiment") or {}).get("experiment_id") or (res.get("experiment") or {}).get("id")
        record_adaption_job("AUTOSCIENTIST_TRAIN", "SUBMITTED", res, dataset_id=req.datasetId, experiment_id=exp_id)
        return res
    except AdaptionClientError as exc:
        _handle_adaption_error(exc, job_type="AUTOSCIENTIST_TRAIN", payload=req.model_dump())


@router.get("/api/adaption/autoscientist/experiments")
def adaption_list_experiments() -> Any:
    client = _get_client()
    try:
        return {"items": client.list_experiments()}
    except AdaptionClientError as exc:
        _handle_adaption_error(exc)


@router.get("/api/adaption/autoscientist/experiments/{experiment_id}")
def adaption_get_experiment(experiment_id: str) -> Any:
    client = _get_client()
    try:
        return client.get_experiment(experiment_id)
    except AdaptionClientError as exc:
        _handle_adaption_error(exc)


@router.post("/api/adaption/autoscientist/experiments/{experiment_id}/cancel")
def adaption_cancel_experiment(experiment_id: str) -> Any:
    client = _get_client()
    try:
        return client.cancel_experiment(experiment_id)
    except AdaptionClientError as exc:
        _handle_adaption_error(exc)


@router.post("/api/adaption/autoscientist/experiments/{experiment_id}/download")
def adaption_download_experiment(experiment_id: str) -> Any:
    client = _get_client()
    try:
        info = download_trained_artifact(client, experiment_id)
        reg = register_model(
            model_name=f"AutoScientist-{experiment_id}",
            model_type="DECISION_SUPPORT_LLM",
            source="ADAPTION",
            version="1.0.0",
            training_dataset="Adaption Adaptive Data",
            experiment_id=experiment_id,
            artifact_path=info["artifactPath"],
            compatible_tasks=["explanation", "advisory_qa", "incident_summary"],
            notes="Downloaded from Adaption AutoScientist. Requires validation and explicit approval before production use.",
        )
        return {**info, "registeredModel": reg}
    except AdaptionClientError as exc:
        _handle_adaption_error(exc)


@router.get("/api/adaption/jobs")
def adaption_jobs() -> dict[str, Any]:
    return {"items": list_adaption_jobs()}


# --- Central Model Registry ---
@router.get("/api/models")
def model_registry_list() -> dict[str, Any]:
    return {"items": list_models()}


@router.get("/api/models/{model_id}")
def model_registry_get(model_id: str) -> dict[str, Any]:
    m = get_model(model_id)
    if not m:
        raise HTTPException(status_code=404, detail="Model not found")
    return m


@router.post("/api/models/register")
def model_registry_register(req: ModelRegisterRequest) -> dict[str, Any]:
    return register_model(
        model_name=req.modelName,
        model_type=req.modelType,
        source=req.source,
        version=req.version,
        training_dataset=req.trainingDataset,
        experiment_id=req.experimentId,
        metrics=req.metrics,
        artifact_path=req.artifactPath,
        inference_endpoint=req.inferenceEndpoint,
        compatible_tasks=req.compatibleTasks,
        notes=req.notes,
    )


@router.post("/api/models/{model_id}/approve")
def model_registry_approve(model_id: str, req: ModelApprovalRequest) -> dict[str, Any]:
    if "read-only" in req.role.lower() or "analyst" in req.role.lower():
        raise HTTPException(status_code=403, detail="Read-only roles cannot approve or promote models.")
    updated = approve_model(
        model_id,
        approved_by=req.approvedBy,
        role=req.role,
        comments=req.comments,
        promote_to_active=req.promoteToActive,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Model not found")
    return updated
