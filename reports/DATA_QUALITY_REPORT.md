# Data quality report

At implementation time, the workspace contained no acquired third-party raw files; consequently no real-source record quality score is reported. Empty inputs are never described as validated.

The FIRMS processor checks essential columns, parseable coordinates and acquisition dates, India bounding box (68–98 E, 6–37 N), UTC timestamp normalization, and duplicate key `(rounded latitude, rounded longitude, UTC time, satellite)`. It preserves provider confidence, records hotspot rather than confirmed-incident semantics, and reports retained rows and removed duplicates. Geometry is point coordinates in WGS84 by provider convention; no regional reprojection occurs. Other source validations await their actual source formats and licenses.
