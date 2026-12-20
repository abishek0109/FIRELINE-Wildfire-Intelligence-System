# Model training guide

The current `/api/v1/models/train-synthetic` workflow trains explicitly synthetic rule-label models for UI and pipeline development. It does not consume these external acquisitions and does not establish real-world predictive performance.

Train a real FireSentinel detector only after acquiring licensed image/label files, validating YOLO boxes and classes, deduplicating by image/content and grouping splits by source/incident to prevent leakage. Report precision, recall, mAP50 and mAP50-95 on a held-out source/region/time set.

Train FireCast only after verified event labels and environmental features are time-aligned, the label definition distinguishes hotspot from confirmed ignition, and chronological/geographic holdouts exist. Report ROC-AUC, PR-AUC, recall and calibration; do not call an uncalibrated score a probability. Spread evaluation needs observed burned-area/perimeter truth, and FireGuard needs suitable exposure/vulnerability labels. Save artifact, feature schema, data hashes, split manifest, metrics and limitations together. Do not train against empty or synthetic data under a real-data name.
