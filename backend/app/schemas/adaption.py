"""Pydantic schemas for Adaption Labs integration & central Model Registry."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

AdaptionConnectionState = Literal[
    "CONNECTED",
    "CONFIGURATION_REQUIRED",
    "INVALID_API_KEY",
    "OFFLINE_DEGRADED",
    "ERROR",
]


class AdaptionStatusResponse(BaseModel):
    connectionState: AdaptionConnectionState
    configured: bool
    sdkInstalled: bool
    baseUrl: str
    lastCheckedAt: str
    lastSyncAt: str | None = None
    capabilities: list[str]
    queuedJobsCount: int = 0
    error: str | None = None


class DatasetCompatibilityRequest(BaseModel):
    path: str = Field(..., description="Workspace-relative or processed dataset filename")
    datasetKind: str = Field("auto", description="text_instruction | preference_pair | tabular_numeric | geospatial | auto")


class DatasetCompatibilityResponse(BaseModel):
    filename: str
    compatible: bool
    datasetKind: str
    format: str
    rowCount: int
    reason: str
    recommendedDestination: Literal["ADAPTION_ADAPTIVE_DATA", "LOCAL_PYTHON_ML", "LOCAL_DATA_PIPELINE"]
    warnings: list[str] = Field(default_factory=list)


class DatasetUploadRequest(BaseModel):
    localDatasetId: str = "fireline_decision_support"
    name: str = "FIRELINE Decision Support Instructions v1"
    description: str = "Traceable text-based wildfire operational advisory & safety-rule QA dataset."
    promptColumn: str = "prompt"
    completionColumn: str = "completion"
    contextColumn: str | None = "context"


class AdaptDatasetRequest(BaseModel):
    datasetId: str
    goal: str = "Improve grounding, clarity, and safety-constraint fidelity for wildfire decision-support advisories."
    removeDuplicates: bool = True
    improveQuality: bool = True
    mitigateHallucination: bool = True


class AutoScientistStartRequest(BaseModel):
    datasetId: str
    baseModel: str
    experimentName: str = "fireline-advisory-assistant-v1"
    objective: str = "Grounded wildfire operational explanation & safety-rule QA"
    evaluationCriteria: list[str] = Field(
        default_factory=lambda: [
            "Safety-rule compliance (RULE-SAFE-01..04)",
            "Grounding against provided context",
            "No fabricated sensor readings or autonomous dispatch claims",
        ]
    )
    hyperparams: dict[str, Any] = Field(default_factory=dict)
    approvedByUser: bool = False


class ModelRegisterRequest(BaseModel):
    modelName: str
    modelType: str
    source: Literal["LOCAL", "ADAPTION"]
    version: str
    trainingDataset: str
    experimentId: str | None = None
    metrics: dict[str, Any] = Field(default_factory=dict)
    artifactPath: str | None = None
    inferenceEndpoint: str | None = None
    compatibleTasks: list[str] = Field(default_factory=list)
    notes: str = ""


class ModelApprovalRequest(BaseModel):
    approvedBy: str
    role: str
    comments: str = ""
    promoteToActive: bool = False
