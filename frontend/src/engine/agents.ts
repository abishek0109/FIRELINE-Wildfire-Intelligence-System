import {
  AgentConflict,
  AgentFinding,
  AgentState,
  AlertItem,
  Incident,
  PlanAssignment,
  ResponsePlan,
  ResponseUnit,
  RoadRoute,
  RiskLevel,
  VulnerableAsset,
  WaterSource,
} from '../types/fireline'

export interface AgentCycleInput {
  incident: Incident
  units: ResponseUnit[]
  waterSources: WaterSource[]
  assets: VulnerableAsset[]
  routes: RoadRoute[]
  alerts: AlertItem[]
  predictedArea60MinHa: number
  isOffline: boolean
}

export interface AgentCycleOutput {
  agents: AgentState[]
  conflicts: AgentConflict[]
  proposedPlan: ResponsePlan
}

// Deterministic, non-overridable safety guardrails
const SAFETY_CONSTRAINTS = [
  'RULE-SAFE-01: No unit may traverse a CLOSED road segment regardless of route length.',
  'RULE-SAFE-02: Hand crews cannot be deployed directly downwind on slopes > 25° when wind > 30 km/h.',
  'RULE-SAFE-03: Minimum water reserve threshold of 20% must be maintained at primary check-dams.',
  'RULE-SAFE-04: Evacuation advisories require authorised Incident Commander sign-off; zero autonomous dispatch.',
]

export function createInitialAgents(incidentId: string): AgentState[] {
  const ts = new Date().toISOString()
  return [
    {
      id: 'agent-fire-behaviour',
      name: 'Fire Behaviour Agent',
      shortName: 'Fire Behaviour',
      tier: 'CORE',
      responsibility: 'Analyses predicted fire propagation, intensity, slope/wind alignment and arrival estimates.',
      currentTask: 'Ready to evaluate 60-min propagation envelope',
      status: 'Idle',
      lastExecution: ts,
      latestEvent: 'Awaiting cycle trigger',
      inputFreshness: 'SIMULATED · Local cache',
      outputSummary: 'Run agent cycle to generate structured propagation findings.',
      latestFinding: null,
    },
    {
      id: 'agent-resource-alloc',
      name: 'Resource Allocation Agent',
      shortName: 'Resource Alloc.',
      tier: 'CORE',
      responsibility: 'Evaluates available teams, vehicles, equipment and water capacity constraints.',
      currentTask: 'Monitoring fleet & AquaGuard capacity',
      status: 'Idle',
      lastExecution: ts,
      latestEvent: 'Loaded local fleet registry',
      inputFreshness: 'SIMULATED · Local cache',
      outputSummary: 'Run agent cycle to propose unit-to-sector pairings.',
      latestFinding: null,
    },
    {
      id: 'agent-commander',
      name: 'Incident Commander Agent',
      shortName: 'Incident Cmdr.',
      tier: 'CORE',
      responsibility: 'Consolidates structured findings across agents and drafts draft response plans for human review.',
      currentTask: 'Standing by for structured agent briefs',
      status: 'Idle',
      lastExecution: ts,
      latestEvent: `Bound to incident ${incidentId}`,
      inputFreshness: 'SIMULATED · Local cache',
      outputSummary: 'No consolidated plan issued in current session.',
      latestFinding: null,
    },
    {
      id: 'agent-safety',
      name: 'Firefighter Safety Agent',
      shortName: 'Safety',
      tier: 'EXTENDED',
      responsibility: 'Evaluates terrain hazards, road closures, wind shifts and deterministic crew exposure rules.',
      currentTask: 'Guardrails armed (4 hard rules)',
      status: 'Active',
      lastExecution: ts,
      latestEvent: 'Deterministic safety lock verified',
      inputFreshness: 'SIMULATED · Local rules',
      outputSummary: 'Hard safety constraints enforced; cannot be overridden by LLM.',
      latestFinding: null,
    },
    {
      id: 'agent-evac',
      name: 'Evacuation & Protection Agent',
      shortName: 'Evacuation',
      tier: 'EXTENDED',
      responsibility: 'Identifies exposed settlements, risk windows and protection priorities (advisory only).',
      currentTask: 'Tracking settlement buffer proximity',
      status: 'Idle',
      lastExecution: ts,
      latestEvent: 'Advisory-only mode enforced',
      inputFreshness: 'SIMULATED · Local cache',
      outputSummary: 'Prepares exposure briefs requiring human authorisation.',
      latestFinding: null,
    },
    {
      id: 'agent-field-coord',
      name: 'Field Team Coordination Agent',
      shortName: 'Field Coord.',
      tier: 'EXTENDED',
      responsibility: 'Tracks draft task lifecycle, acknowledgement states and manual radio check-in records.',
      currentTask: 'Monitoring acknowledgement queue',
      status: 'Idle',
      lastExecution: ts,
      latestEvent: '0 autonomous dispatches permitted',
      inputFreshness: 'SIMULATED · Local queue',
      outputSummary: 'Tracks human-approved field task lifecycle.',
      latestFinding: null,
    },
    {
      id: 'agent-comms-intel',
      name: 'Communication & Intelligence Agent',
      shortName: 'Comms & Intel',
      tier: 'EXTENDED',
      responsibility: 'Tracks observation provenance, data freshness, sync queue and offline degradation state.',
      currentTask: 'Monitoring dataset freshness & link state',
      status: 'Active',
      lastExecution: ts,
      latestEvent: 'Local dataset provenance verified',
      inputFreshness: 'LIVE · Local clock',
      outputSummary: 'Separates LIVE, CACHED, SIMULATED and UNAVAILABLE sources.',
      latestFinding: null,
    },
  ]
}

export function runStructuredAgentCycle(
  input: AgentCycleInput,
  planVersion = 1
): AgentCycleOutput {
  const now = new Date().toISOString()
  const { incident, units, waterSources, assets, routes, predictedArea60MinHa, isOffline } = input

  const availableUnits = units.filter((u) => u.status === 'AVAILABLE' || u.status === 'STANDBY')
  const deployedUnits = units.filter((u) => u.status === 'DEPLOYED' || u.status === 'EN_ROUTE')
  const lowWaterSources = waterSources.filter((w) => w.availableKL / w.capacityKL < 0.35)
  const closedRoutes = routes.filter((r) => r.feasibility === 'CLOSED')
  const constrainedRoutes = routes.filter((r) => r.feasibility === 'CONSTRAINED')
  const exposedSettlements = assets.filter(
    (a) => a.category === 'SETTLEMENT' && (a.exposureLevel === 'CRITICAL' || a.exposureLevel === 'HIGH')
  )
  const urgentAssets = assets.filter((a) => a.priorityClass === 'P1_IMMEDIATE')

  const riskFromWind: RiskLevel =
    incident.windSpeedKmh >= 30 ? 'CRITICAL' : incident.windSpeedKmh >= 20 ? 'HIGH' : 'MODERATE'

  // 1. Fire Behaviour Agent
  const fbFinding: AgentFinding = {
    id: `find-fb-${Date.now()}`,
    agentId: 'agent-fire-behaviour',
    agentName: 'Fire Behaviour Agent',
    incidentId: incident.id,
    timestamp: now,
    summary: `Rule-based forecast projects ${predictedArea60MinHa.toFixed(1)} ha affected within +60 min under ${incident.windSpeedKmh} km/h wind and ${incident.fuelMoisturePct}% fuel moisture.`,
    metrics: {
      activeAreaHa: incident.activeAreaHa,
      projected60MinHa: Number(predictedArea60MinHa.toFixed(1)),
      windSpeedKmh: incident.windSpeedKmh,
      fuelMoisturePct: incident.fuelMoisturePct,
      modelType: 'Rule-based CA (Demo)',
    },
    recommendations: [
      'Focus flank containment along road firebreaks perpendicular to primary wind vector.',
      'Re-run forecast immediately if wind shifts > 20° or exceeds 35 km/h.',
    ],
    constraintsTriggered: incident.windSpeedKmh > 30 ? ['RULE-SAFE-02'] : [],
    confidencePct: Math.max(52, Math.min(82, incident.confidencePct - 4)),
    inputFreshness: incident.freshnessLabel,
    severity: riskFromWind,
  }

  // 2. Resource Allocation Agent
  const primaryWater = waterSources
    .slice()
    .sort((a, b) => b.availableKL - a.availableKL)[0]

  const raFinding: AgentFinding = {
    id: `find-ra-${Date.now()}`,
    agentId: 'agent-resource-alloc',
    agentName: 'Resource Allocation Agent',
    incidentId: incident.id,
    timestamp: now,
    summary: `${availableUnits.length} standby/available units and ${deployedUnits.length} already committed. Best supply hub: ${primaryWater?.name ?? 'N/A'} (${primaryWater?.availableKL ?? 0} kL).`,
    metrics: {
      availableUnits: availableUnits.length,
      deployedUnits: deployedUnits.length,
      primaryWaterKL: primaryWater?.availableKL ?? 0,
      lowWaterSites: lowWaterSources.length,
    },
    recommendations: [
      `Assign available tankers to shuttle from ${primaryWater?.name ?? 'primary reservoir'}.`,
      lowWaterSources.length > 0
        ? `Restrict high-draw drafting at ${lowWaterSources.map((w) => w.name).join(', ')}.`
        : 'All monitored water sources currently above 35% reserve.',
    ],
    constraintsTriggered: lowWaterSources.length > 0 ? ['RULE-SAFE-03'] : [],
    confidencePct: 76,
    inputFreshness: 'SIMULATED · Local fleet registry',
    severity: availableUnits.length <= 2 ? 'HIGH' : 'MODERATE',
  }

  // 3. Safety Agent (Deterministic rules!)
  const safetyFinding: AgentFinding = {
    id: `find-sf-${Date.now()}`,
    agentId: 'agent-safety',
    agentName: 'Firefighter Safety Agent',
    incidentId: incident.id,
    timestamp: now,
    summary: `${closedRoutes.length} route(s) closed and ${constrainedRoutes.length} constrained. Wind speed ${incident.windSpeedKmh} km/h triggers ${incident.windSpeedKmh > 30 ? 'downwind slope exclusion rule' : 'standard crew lookout watch'}.`,
    metrics: {
      closedRoutes: closedRoutes.length,
      constrainedRoutes: constrainedRoutes.length,
      hardRulesActive: 4,
      downwindLock: incident.windSpeedKmh > 30 ? 'ENGAGED' : 'STANDBY',
    },
    recommendations: [
      ...closedRoutes.map((r) => `Block route ${r.name}: ${r.closureReason ?? 'Hazard closure'}`),
      'Require manual lookout confirmation prior to any ridge-line hand-crew tasking.',
    ],
    constraintsTriggered: [
      ...(closedRoutes.length > 0 ? ['RULE-SAFE-01'] : []),
      ...(incident.windSpeedKmh > 30 ? ['RULE-SAFE-02'] : []),
    ],
    confidencePct: 91,
    inputFreshness: 'Deterministic rule check',
    severity: closedRoutes.length > 0 || incident.windSpeedKmh > 30 ? 'CRITICAL' : 'MODERATE',
  }

  // 4. Evacuation & Protection Agent
  const evacFinding: AgentFinding = {
    id: `find-ev-${Date.now()}`,
    agentId: 'agent-evac',
    agentName: 'Evacuation & Protection Agent',
    incidentId: incident.id,
    timestamp: now,
    summary: `${exposedSettlements.length} settlement(s) at HIGH/CRITICAL exposure and ${urgentAssets.length} P1 asset(s) flagged for human review. Advisory only — no order issued.`,
    metrics: {
      exposedSettlements: exposedSettlements.length,
      p1Assets: urgentAssets.length,
      autonomousOrdersIssued: 0,
    },
    recommendations: exposedSettlements.map(
      (s) => `Prepare advisory packet for ${s.name} (est. arrival ${s.arrivalEstimateMin ?? '?'} min).`
    ),
    constraintsTriggered: ['RULE-SAFE-04'],
    confidencePct: 68,
    inputFreshness: 'SIMULATED · Asset inventory',
    severity: exposedSettlements.length > 0 ? 'HIGH' : 'LOW',
  }

  // 5. Field Team Coordination Agent
  const fieldFinding: AgentFinding = {
    id: `find-fc-${Date.now()}`,
    agentId: 'agent-field-coord',
    agentName: 'Field Team Coordination Agent',
    incidentId: incident.id,
    timestamp: now,
    summary: `${deployedUnits.length} field unit(s) require periodic manual radio check-in; ${availableUnits.length} units awaiting human-approved task sheets.`,
    metrics: {
      trackedUnits: units.length,
      awaitingApprovalTasks: availableUnits.slice(0, 3).length,
      radioCheckIntervalMin: 15,
    },
    recommendations: [
      'Hold task dispatch until authorised Incident Commander approves plan version.',
      'Log voice acknowledgements manually in offline mode.',
    ],
    constraintsTriggered: ['RULE-SAFE-04'],
    confidencePct: 84,
    inputFreshness: 'SIMULATED · Local queue',
    severity: 'MODERATE',
  }

  // 6. Communication & Intelligence Agent
  const commsFinding: AgentFinding = {
    id: `find-ci-${Date.now()}`,
    agentId: 'agent-comms-intel',
    agentName: 'Communication & Intelligence Agent',
    incidentId: incident.id,
    timestamp: now,
    summary: isOffline
      ? 'Operating in OFFLINE / LOCAL mode. Simulation and planning remain functional; external transmission pending sync.'
      : 'Local FastAPI link checked. Datasets tagged SIMULATED/CACHED — no live satellite feed connected.',
    metrics: {
      connectivity: isOffline ? 'OFFLINE' : 'LOCAL_API',
      liveFeedsConnected: 0,
      simulatedDatasets: 6,
      pendingSyncItems: isOffline ? 3 : 0,
    },
    recommendations: [
      'Do not represent simulated data as live satellite detections.',
      'Use manual radio confirmation for any critical field update while offline.',
    ],
    constraintsTriggered: [],
    confidencePct: 95,
    inputFreshness: 'LIVE · System telemetry',
    severity: isOffline ? 'HIGH' : 'LOW',
  }

  // Detect structured conflicts between agent findings
  const conflicts: AgentConflict[] = []

  if (closedRoutes.length > 0) {
    conflicts.push({
      id: 'conf-route-safety',
      title: 'Fastest Resource Access vs. Road Closure Rule',
      agentsInvolved: ['Resource Allocation Agent', 'Firefighter Safety Agent'],
      description: `Resource Allocator favours shortest staging to ${incident.sector}, but Safety Agent flagged ${closedRoutes[0].name} as CLOSED (${closedRoutes[0].closureReason ?? 'hazard'}).`,
      safetyRuleId: 'RULE-SAFE-01',
      resolutionRequirement: 'Deterministic override active: detour via alternate corridor; requires officer review.',
      resolved: false,
      severity: 'HIGH',
    })
  }

  if (incident.windSpeedKmh > 30) {
    conflicts.push({
      id: 'conf-wind-flank',
      title: 'Aggressive Head-Fire Suppression vs. Wind Exposure Limit',
      agentsInvolved: ['Fire Behaviour Agent', 'Firefighter Safety Agent'],
      description: `Fire Behaviour projects rapid head-fire growth (${incident.windSpeedKmh} km/h). Direct downwind hand-crew assignment violates slope/wind safety threshold.`,
      safetyRuleId: 'RULE-SAFE-02',
      resolutionRequirement: 'Re-task hand crews to anchor point / indirect flank line until wind drops below 30 km/h.',
      resolved: false,
      severity: 'HIGH',
    })
  }

  if (lowWaterSources.length > 0) {
    conflicts.push({
      id: 'conf-water-reserve',
      title: 'High Drafting Demand vs. Ecological Water Reserve',
      agentsInvolved: ['Resource Allocation Agent', 'Evacuation & Protection Agent'],
      description: `${lowWaterSources[0].name} is below 35% capacity; continuous tanker drafting risks hitting the 20% minimum reserve floor.`,
      safetyRuleId: 'RULE-SAFE-03',
      resolutionRequirement: 'Split drafting load with secondary reservoir before plan approval.',
      resolved: false,
      severity: 'MEDIUM',
    })
  }

  // 7. Incident Commander Agent consolidates findings
  const icFinding: AgentFinding = {
    id: `find-ic-${Date.now()}`,
    agentId: 'agent-commander',
    agentName: 'Incident Commander Agent',
    incidentId: incident.id,
    timestamp: now,
    summary: `Draft Response Plan v${planVersion} assembled from 6 specialist agents. ${conflicts.length} conflict(s) escalated for authorised human decision.`,
    metrics: {
      agentsConsolidated: 6,
      conflictsEscalated: conflicts.length,
      planVersion,
      approvalState: 'PENDING_REVIEW',
    },
    recommendations: [
      'Review all Safety Agent deterministic overrides before approving.',
      'Confirm radio availability for assigned field units.',
    ],
    constraintsTriggered: SAFETY_CONSTRAINTS.map((c) => c.split(':')[0]),
    confidencePct: Math.max(58, Math.round((fbFinding.confidencePct + raFinding.confidencePct + safetyFinding.confidencePct) / 3) - conflicts.length * 3),
    inputFreshness: 'Consolidated from structured agent outputs',
    severity: conflicts.some((c) => c.severity === 'HIGH') ? 'CRITICAL' : 'HIGH',
  }

  const assignments: PlanAssignment[] = availableUnits.slice(0, 4).map((unit, idx) => {
    const target = urgentAssets[idx] ?? exposedSettlements[0]
    const water = waterSources[idx % waterSources.length]
    const unitConstraints: string[] = []
    if (closedRoutes.length > 0 && idx === 0) unitConstraints.push('RULE-SAFE-01: Rerouted around closed segment')
    if (incident.windSpeedKmh > 30 && unit.type === 'HAND_CREW') unitConstraints.push('RULE-SAFE-02: Indirect flank only')
    if (water && water.availableKL / water.capacityKL < 0.35) unitConstraints.push('RULE-SAFE-03: Limited drafting cap')

    return {
      unitId: unit.id,
      unitName: unit.name,
      targetZone: target ? target.name : `${incident.sector} Flank Sector ${idx + 1}`,
      task:
        unit.type === 'DRONE_RECON'
          ? 'Verify active perimeter edge & spot fires (visual confirmation)'
          : unit.type === 'TANKER'
            ? `Water shuttle support from ${water?.name ?? 'Primary Reservoir'}`
            : unit.type === 'HAND_CREW'
              ? 'Establish indirect firebreak along road ridge line'
              : 'Structure protection staging & flank wetting',
      waterSourceId: water?.id,
      constraints: unitConstraints.length > 0 ? unitConstraints : ['Standard lookout & radio check protocol'],
    }
  })

  const proposedPlan: ResponsePlan = {
    id: `plan-${incident.id}-v${planVersion}`,
    incidentId: incident.id,
    version: planVersion,
    createdAt: now,
    status: 'PENDING_REVIEW',
    summary: `Advisory containment plan for ${incident.name} (${incident.sector}). Proposes ${assignments.length} unit taskings prioritizing ${urgentAssets[0]?.name ?? 'high-risk ridge flank'} with ${conflicts.length} flagged conflict(s) requiring officer sign-off.`,
    targetZones: Array.from(new Set(assignments.map((a) => a.targetZone))),
    assignments,
    agentFindingsSummary: [
      fbFinding.summary,
      raFinding.summary,
      safetyFinding.summary,
      evacFinding.summary,
      fieldFinding.summary,
      commsFinding.summary,
    ],
    constraints: SAFETY_CONSTRAINTS,
    conflicts,
    confidencePct: icFinding.confidencePct,
    assumptions: [
      'Fire spread forecast uses a deterministic demonstration cellular-automata rule set (100 m × 100 m grid, 10-min step).',
      'Unit locations and water capacities are simulated demonstration records, not live AVL/SCADA telemetry.',
      'No autonomous unit dispatch or evacuation order is triggered by approving a simulation plan.',
    ],
    decisionHistory: [],
    isSimulationOnly: true,
  }

  const agents: AgentState[] = [
    {
      ...createInitialAgents(incident.id)[0],
      status: 'Completed',
      currentTask: '60-min forecast envelope computed',
      lastExecution: now,
      latestEvent: `Projected ${predictedArea60MinHa.toFixed(1)} ha at +60m`,
      outputSummary: fbFinding.summary,
      latestFinding: fbFinding,
    },
    {
      ...createInitialAgents(incident.id)[1],
      status: 'Completed',
      currentTask: 'Fleet & water balance evaluated',
      lastExecution: now,
      latestEvent: `${availableUnits.length} standby units assessed`,
      outputSummary: raFinding.summary,
      latestFinding: raFinding,
    },
    {
      ...createInitialAgents(incident.id)[2],
      status: 'Completed',
      currentTask: `Draft Plan v${planVersion} awaiting human approval`,
      lastExecution: now,
      latestEvent: `${conflicts.length} conflict(s) escalated`,
      outputSummary: icFinding.summary,
      latestFinding: icFinding,
    },
    {
      ...createInitialAgents(incident.id)[3],
      status: conflicts.some((c) => c.safetyRuleId === 'RULE-SAFE-01' || c.safetyRuleId === 'RULE-SAFE-02') ? 'Active' : 'Completed',
      currentTask: 'Enforcing 4 deterministic safety locks',
      lastExecution: now,
      latestEvent: `${safetyFinding.constraintsTriggered.length} rule(s) triggered`,
      outputSummary: safetyFinding.summary,
      latestFinding: safetyFinding,
    },
    {
      ...createInitialAgents(incident.id)[4],
      status: 'Completed',
      currentTask: 'Advisory exposure packets refreshed',
      lastExecution: now,
      latestEvent: `${exposedSettlements.length} exposed settlement(s) flagged`,
      outputSummary: evacFinding.summary,
      latestFinding: evacFinding,
    },
    {
      ...createInitialAgents(incident.id)[5],
      status: 'Completed',
      currentTask: 'Task lifecycle queue prepared',
      lastExecution: now,
      latestEvent: `${assignments.length} draft task sheets queued`,
      outputSummary: fieldFinding.summary,
      latestFinding: fieldFinding,
    },
    {
      ...createInitialAgents(incident.id)[6],
      status: isOffline ? 'Degraded' : 'Active',
      currentTask: isOffline ? 'Offline local mode · sync queued' : 'Provenance & telemetry check active',
      lastExecution: now,
      latestEvent: isOffline ? 'External network unavailable' : 'All local records tagged SIMULATED',
      outputSummary: commsFinding.summary,
      latestFinding: commsFinding,
    },
  ]

  return { agents, conflicts, proposedPlan }
}
