# Adaption Training Results (Live Verified Record)

Official platform: https://adaptionlabs.ai/app  
Production API base URL (verified live): `https://api.prod.adaptionlabs.ai`  
Official Python SDK: `adaption v0.21.0`

## Live Verified Results Completed (2026-12-23)

| Step | Status | Real Verified Output |
|---|---|---|
| Live authentication (`check_status()`) | **CONNECTED** | Authenticated via gitignored `.env` (`ADAPTION_API_KEY`). `sdkInstalled: true`. |
| List supported AutoScientist base models | **SUCCESS** | `google/gemma-3-4b-pt`, `google/gemma-4-31B-it`, `google/gemma-4-31B-it-VLM`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`. |
| Upload traceable seed dataset (`fireline_decision_support.jsonl`) | **SUCCESS** | Source Dataset ID: **`ebb5402c-9751-4ee7-8d38-0a7287e6ca7c`** (`12` rows, `status: "succeeded"`). |
| **Adaptive Data `adapt` run** | **SUCCEEDED** | Run ID: **`dataset-b9283f9a-9762-4a2c-a9a9-c72427c6b637-1798017628273`** · Adapted Dataset ID: **`b9283f9a-9762-4a2c-a9a9-c72427c6b637`** (`12/12` rows, `100%`, `error_data: null`). Estimate: `11 min`, `1 credit`. |
| **Dataset quality evaluation** | **SUCCEEDED** | Quality score **`7.0 → 7.8` (+11.4% improvement)** · Grade `B → B` · Overall gain **`+6.24%`** · Completion quality gain **`+1.08` (+13.2%)** · Message quality gain `-0.17` (`-2.6%`) · Percentile after: `25.6`. |
| **AutoScientist `recommend-hyperparams`** | **SUCCEEDED** | `google/gemma-3-4b-pt`: `lora`, `lora_r=16`, `lora_alpha=32`, `learning_rate=5e-05`, `n_epochs=1`, `lr_scheduler_type=linear`, `warmup_ratio=0.03`, `batch_size=max`, `lora_trainable_modules=all-linear`. |
| **AutoScientist `create` training run** | **BLOCKED (MIN ROWS)** | Real API response HTTP `400`: *"Fine-tuning requires at least 1,000 training rows. Current effective size is 12. Increase your dataset or add augmentation to reach the minimum."* |
| Export adapted dataset locally | Recorded | See `data/adaption/exports/` & SQLite `adaption_jobs`. |

## Honest Next Step for Fine-Tuning
To launch an actual **AutoScientist** LoRA fine-tuning run on `google/gemma-3-4b-pt`, either:
1. Supply **≥ 1,000 human-reviewed text instruction rows** grounded in real wildfire operational reports, **or**
2. Approve **Adaptive Data augmentation** (`augmentation_domain_rows` / `sdk.datasets.augment`) inside Adaption Labs to expand `b9283f9a-9762-4a2c-a9a9-c72427c6b637` from 12 → 1,000+ rows.

*(Rotate the pasted `ADAPTION_API_KEY` inside your Adaption Labs dashboard after the hackathon.)*

## Local Numerical ML Results (Separate from Adaption)
See [ML_ARCHITECTURE.md](ML_ARCHITECTURE.md): `logistic_regression_calibrated` (`CV ROC-AUC 0.8327`, holdout `ROC-AUC 0.8240`, `PR-AUC 0.5400`, `Brier 0.1122`).
