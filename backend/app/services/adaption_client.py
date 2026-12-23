"""Adaption Labs official SDK & documented REST API client.

Official platform: https://adaptionlabs.ai/app
Official docs:     https://docs.adaptionlabs.ai/
Official SDK:      pip install adaption

Security contract:
- Reads API key solely from ADAPTION_API_KEY environment variable.
- Never hardcodes, logs, or exposes API keys in responses or exceptions.
- Never fabricates experiment IDs, job statuses, or training success.
"""

from __future__ import annotations

import importlib.util
import logging
import os
import time
from datetime import datetime, timezone
from typing import Any

import httpx

logger = logging.getLogger("fireline.adaption")

DEFAULT_BASE_URL = "https://api.prod.adaptionlabs.ai"
DEFAULT_TIMEOUT_SEC = 30.0
MAX_RETRIES = 2

DOCUMENTED_CAPABILITIES = [
    "Adaptive Data: dataset upload/create, status, quality evaluation, adapt, augment, download",
    "AutoScientist: list base models, recommend hyperparameters, start/monitor/cancel experiment, download artifact (.tgz)",
    "Responses API: hosted/custom checkpoint inference via /api/v1/responses",
]


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _sdk_available() -> bool:
    return importlib.util.find_spec("adaption") is not None


class AdaptionClientError(RuntimeError):
    """Safe error wrapper that never includes raw credentials."""

    def __init__(self, code: str, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class AdaptionClient:
    """Thin wrapper over official Adaption SDK and documented /api/v1 endpoints."""

    def __init__(
        self,
        api_key: str | None = None,
        base_url: str | None = None,
        timeout_sec: float | None = None,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        # Read from environment dynamically if not explicitly injected (useful in tests)
        raw_key = api_key if api_key is not None else os.environ.get("ADAPTION_API_KEY", "")
        self._api_key = raw_key.strip() if raw_key and raw_key.strip() != "your_adaption_api_key_here" else ""
        self.base_url = (base_url or os.environ.get("ADAPTION_BASE_URL") or DEFAULT_BASE_URL).rstrip("/")
        self.timeout_sec = float(timeout_sec or os.environ.get("ADAPTION_TIMEOUT_SEC") or DEFAULT_TIMEOUT_SEC)
        self._transport = transport
        self.last_sync_at: str | None = None

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key)

    @property
    def sdk_installed(self) -> bool:
        return _sdk_available()

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self._api_key}",
            "Accept": "application/json",
            "User-Agent": "FIRELINE-Command/2.0 (OotyHacks2026)",
        }

    def _require_key(self) -> None:
        if not self.is_configured:
            raise AdaptionClientError(
                "CONFIGURATION_REQUIRED",
                "ADAPTION_API_KEY is not configured. Copy .env.example to .env and add your key from https://adaptionlabs.ai/app -> Settings -> API keys.",
            )

    def _request(
        self,
        method: str,
        path: str,
        *,
        json_body: dict[str, Any] | None = None,
        params: dict[str, Any] | None = None,
        files: dict[str, Any] | None = None,
        stream_bytes: bool = False,
    ) -> Any:
        self._require_key()
        url = f"{self.base_url}{path}"
        last_err: Exception | None = None

        for attempt in range(MAX_RETRIES + 1):
            try:
                with httpx.Client(timeout=self.timeout_sec, transport=self._transport) as client:
                    resp = client.request(
                        method,
                        url,
                        headers=self._headers(),
                        json=json_body,
                        params=params,
                        files=files,
                    )
                if resp.status_code == 401 or resp.status_code == 403:
                    raise AdaptionClientError(
                        "INVALID_API_KEY",
                        f"Adaption authentication failed (HTTP {resp.status_code}). Verify ADAPTION_API_KEY.",
                        status_code=resp.status_code,
                    )
                if resp.status_code >= 500 and attempt < MAX_RETRIES:
                    time.sleep(0.4 * (attempt + 1))
                    continue
                if resp.status_code >= 400:
                    detail = resp.text[:300]
                    # Scrub key if echoed unexpectedly
                    if self._api_key:
                        detail = detail.replace(self._api_key, "[REDACTED]")
                    raise AdaptionClientError(
                        "API_ERROR",
                        f"Adaption API {method} {path} returned HTTP {resp.status_code}: {detail}",
                        status_code=resp.status_code,
                    )
                self.last_sync_at = _utc_now()
                if stream_bytes:
                    return resp.content
                if resp.content:
                    return resp.json()
                return {}
            except AdaptionClientError:
                raise
            except (httpx.ConnectError, httpx.TimeoutException, httpx.NetworkError) as exc:
                last_err = exc
                if attempt < MAX_RETRIES:
                    time.sleep(0.3 * (attempt + 1))
                    continue
                logger.warning("Adaption request unreachable: %s %s (%s)", method, path, type(exc).__name__)
                raise AdaptionClientError(
                    "OFFLINE_DEGRADED",
                    f"Adaption API unreachable ({type(exc).__name__}). FIRELINE continues in offline mode.",
                ) from exc

        raise AdaptionClientError("OFFLINE_DEGRADED", f"Adaption request failed after retries: {type(last_err).__name__}")

    def check_status(self, queued_jobs_count: int = 0) -> dict[str, Any]:
        checked_at = _utc_now()
        if not self.is_configured:
            return {
                "connectionState": "CONFIGURATION_REQUIRED",
                "configured": False,
                "sdkInstalled": self.sdk_installed,
                "baseUrl": self.base_url,
                "lastCheckedAt": checked_at,
                "lastSyncAt": self.last_sync_at,
                "capabilities": DOCUMENTED_CAPABILITIES,
                "queuedJobsCount": queued_jobs_count,
                "error": "ADAPTION_API_KEY is not set in environment. External Adaption workflows are disabled until configured.",
            }
        try:
            # Lightweight documented list call to verify credentials & connectivity
            self._request("GET", "/api/v1/datasets", params={"limit": 1})
            return {
                "connectionState": "CONNECTED",
                "configured": True,
                "sdkInstalled": self.sdk_installed,
                "baseUrl": self.base_url,
                "lastCheckedAt": checked_at,
                "lastSyncAt": self.last_sync_at,
                "capabilities": DOCUMENTED_CAPABILITIES,
                "queuedJobsCount": queued_jobs_count,
                "error": None,
            }
        except AdaptionClientError as exc:
            state = exc.code if exc.code in ("INVALID_API_KEY", "OFFLINE_DEGRADED") else "ERROR"
            return {
                "connectionState": state,
                "configured": True,
                "sdkInstalled": self.sdk_installed,
                "baseUrl": self.base_url,
                "lastCheckedAt": checked_at,
                "lastSyncAt": self.last_sync_at,
                "capabilities": DOCUMENTED_CAPABILITIES,
                "queuedJobsCount": queued_jobs_count,
                "error": exc.message,
            }

    # --- Official Python SDK helper (adaption >= 0.21.0) ---
    def get_sdk_client(self) -> Any:
        self._require_key()
        if not self.sdk_installed:
            raise AdaptionClientError("SDK_NOT_INSTALLED", "Install official SDK with: pip install adaption")
        from adaption import Adaption

        return Adaption(
            api_key=self._api_key,
            base_url=self.base_url,
            timeout=self.timeout_sec,
        )

    def upload_file_via_sdk(
        self,
        file_path: str,
        *,
        name: str,
        column_mapping: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        try:
            sdk = self.get_sdk_client()
            kwargs: dict[str, Any] = {"name": name}
            if column_mapping:
                kwargs["column_mapping"] = column_mapping
            resp = sdk.datasets.upload_file(file_path, **kwargs)
            self.last_sync_at = _utc_now()
            if hasattr(resp, "model_dump"):
                return resp.model_dump()
            if hasattr(resp, "to_dict"):
                return resp.to_dict()
            return {"raw": str(resp)}
        except AdaptionClientError:
            raise
        except Exception as exc:
            msg = str(exc)
            if self._api_key:
                msg = msg.replace(self._api_key, "[REDACTED]")
            raise AdaptionClientError("API_ERROR", f"Adaption SDK upload_file failed: {msg}") from exc

    # --- Documented Adaptive Data endpoints (/api/v1/datasets) ---
    def list_datasets(self, limit: int = 25) -> Any:
        return self._request("GET", "/api/v1/datasets", params={"limit": limit})

    def create_dataset(self, payload: dict[str, Any]) -> Any:
        return self._request("POST", "/api/v1/datasets", json_body=payload)

    def get_dataset(self, dataset_id: str) -> Any:
        return self._request("GET", f"/api/v1/datasets/{dataset_id}")

    def get_dataset_status(self, dataset_id: str) -> Any:
        return self._request("GET", f"/api/v1/datasets/{dataset_id}/status")

    def adapt_dataset(self, dataset_id: str, payload: dict[str, Any]) -> Any:
        return self._request("POST", f"/api/v1/datasets/{dataset_id}/adapt", json_body=payload)

    def get_dataset_evaluation(self, dataset_id: str) -> Any:
        return self._request("GET", f"/api/v1/datasets/{dataset_id}/evaluation")

    def download_dataset(self, dataset_id: str) -> bytes:
        return self._request("GET", f"/api/v1/datasets/{dataset_id}/download", stream_bytes=True)

    # --- Documented AutoScientist endpoints (/api/v1/autoscientist) ---
    def list_base_models(self) -> Any:
        return self._request("GET", "/api/v1/autoscientist/models")

    def recommend_hyperparams(self, payload: dict[str, Any]) -> Any:
        return self._request("POST", "/api/v1/autoscientist/recommend-hyperparams", json_body=payload)

    def start_autoscientist(self, payload: dict[str, Any]) -> Any:
        return self._request("POST", "/api/v1/autoscientist", json_body=payload)

    def list_experiments(self) -> Any:
        return self._request("GET", "/api/v1/autoscientist")

    def get_experiment(self, experiment_id: str) -> Any:
        return self._request("GET", f"/api/v1/autoscientist/{experiment_id}")

    def cancel_experiment(self, experiment_id: str) -> Any:
        return self._request("POST", f"/api/v1/autoscientist/{experiment_id}/cancel")

    def download_experiment_artifact(self, experiment_id: str) -> bytes:
        return self._request("GET", f"/api/v1/autoscientist/{experiment_id}/download", stream_bytes=True)
