# Multi-Agent Architecture (`backend/app/agents.py` & `frontend/src/engine/agents.ts`)

Aligned with `FIRELINE_Software_Requirements_and_Technical_Architecture_FINAL.pdf` Section 19.

## Seven Specialised Software Agents
1. **Incident Commander Agent** (`agent-commander`) — Consolidates all 6 specialist briefs, detects conflicts, drafts versioned response plans for human review.
2. **Fire Behaviour Agent** (`agent-fire-behaviour`) — Consumes A2, A3, A4; interprets ML-coupled +60m spread envelope & wind thresholds.
3. **Resource Allocation Agent** (`agent-resource-alloc`) — Consumes A6 & `core_reference/resources.csv`; proposes Hungarian+Dijkstra assignments respecting capacity & cooldown.
4. **Firefighter Safety Agent** (`agent-safety`) — Enforces deterministic non-overridable rules (`RULE-SAFE-01..04`); cannot be overridden by any LLM or confidence score.
5. **Evacuation & Protection Agent** (`agent-evac`) — Monitors exposed settlements & prepares **advisory-only** briefs (`0` autonomous orders issued).
6. **Field Team Coordination Agent** (`agent-field-coord`) — Prepares draft task packages requiring approval and manual radio acknowledgement.
7. **Communication & Intelligence Agent** (`agent-comms-intel`) — Tracks A1/A4 data quality, packet quarantine counts, offline/degraded state, and strict `LIVE / CACHED / SIMULATED / UNAVAILABLE` labels.

## Deterministic Hard Safety Rules
- `RULE-SAFE-01`: No unit may traverse a `CLOSED` road segment regardless of route length.
- `RULE-SAFE-02`: Hand crews cannot deploy downwind on slopes > 25° when wind > 30 km/h.
- `RULE-SAFE-03`: Maintain minimum 20% water reserve at primary check-dams.
- `RULE-SAFE-04`: Evacuation advisories require authorised human sign-off; zero autonomous dispatch.

## Event Envelope & Decision Cycle
1. Gather validated A1 observations & A4 uncertainty.
2. Run A2 ignition risk & A3 +60m propagation.
3. Run A6 Hungarian+Dijkstra resource allocation.
4. Emit versioned `event_envelope` JSON records (`event_id`, `incident_id`, `event_type`, `producer_agent`, `schema_version`, `occurred_at`, `confidence`, `data_status`, `summary`).
5. Detect conflicts (`conf-route-safety`, `conf-wind-flank`, `conf-water-reserve`).
6. Consolidate into draft response plan requiring human approval (`APPROVE / MODIFY / REJECT` gated by operator role; read-only analysts return HTTP `403`).
7. Persist decisions in SQLite audit trail (`plan_decisions` + `events`).

## Safety Boundaries
- Never contacts real emergency services.
- Never issues autonomous evacuation orders or crew dispatches.
- No unrestricted free-form LLM chat for safety validation or routing.
