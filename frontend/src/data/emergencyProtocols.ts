export interface EmergencyProtocol {
  id: string
  code: string
  title: string
  category: string
  severity: 'CRITICAL' | 'HIGH' | 'MODERATE'
  summary: string
  steps: string[]
  safetyRuleId?: string
  version: number
  updatedAt?: string
}

export const CACHED_EMERGENCY_PROTOCOLS: EmergencyProtocol[] = [
  {
    id: 'PROTO-LCES-01',
    code: 'LCES-01',
    title: 'Lookouts, Communications, Escape Routes & Safety Zones',
    category: 'LIFE_SAFETY',
    severity: 'CRITICAL',
    summary: 'Mandatory field verification before engaging any active wildfire flank or ridge line.',
    safetyRuleId: 'RULE-SAFE-01',
    version: 1,
    steps: [
      'Assign a dedicated Lookout with clear sightlines to both fire behavior and working crew.',
      'Verify two-way Communications (primary VHF/radio channel + backup offline log protocol).',
      'Identify at least TWO unobstructed Escape Routes away from uphill/chimney terrain.',
      'Confirm a Safety Zone large enough to shelter the entire crew from radiant heat without deploying shelters.',
      'Re-evaluate immediately when wind speed shifts > 10 km/h or direction shifts > 30°.',
    ],
  },
  {
    id: 'PROTO-DEADZONE-02',
    code: 'COMMS-02',
    title: 'Forest Connectivity Blackout & Offline Operations SOP',
    category: 'COMMUNICATIONS',
    severity: 'HIGH',
    summary: 'Procedures when cellular/internet connectivity is lost inside dense shola or canyon sectors.',
    safetyRuleId: 'RULE-SAFE-04',
    version: 1,
    steps: [
      'Continue recording all incident detections, GPS fixes, photos, and status updates inside FIRELINE local storage.',
      'Do NOT clear browser/app storage while Pending Sync count > 0.',
      'Relay critical life-safety changes over VHF radio and mark alerts as RADIO_CONFIRMED only after voice acknowledgement.',
      'If GPS fix is unavailable under heavy canopy, log sector grid cell & landmark manually with explicit MANUAL provenance.',
      'Upon exiting dead-zone, allow automatic sync to complete and review any flagged conflicts before clearing device cache.',
    ],
  },
  {
    id: 'PROTO-WATER-03',
    code: 'WATER-03',
    title: 'Minimum Reservoir Reserve Floor Enforcement',
    category: 'RESOURCES',
    severity: 'HIGH',
    summary: 'Protects emergency reserve capacity across reservoirs, lakes, and static tanks.',
    safetyRuleId: 'RULE-SAFE-02',
    version: 1,
    steps: [
      'Maintain at least 20% minimum water reserve floor at every primary source unless Incident Commander logs an exception.',
      'Log tank remaining volume locally during every refill cycle so control room allocations stay accurate.',
      'Switch drafting units to alternate open check-dams or static tanks when any site reports LOW_LEVEL.',
    ],
  },
  {
    id: 'PROTO-EVAC-04',
    code: 'EVAC-04',
    title: 'Advisory-Only Evacuation Support & Human Sign-Off',
    category: 'EVACUATION',
    severity: 'CRITICAL',
    summary: 'Ensures no automated AI output ever triggers an unverified evacuation order or team dispatch.',
    safetyRuleId: 'RULE-SAFE-03',
    version: 1,
    steps: [
      'Treat all Flamecast / offline ML arrival estimates as ADVISORY decision support only.',
      'Cross-check road closures and smoke visibility before proposing evacuation corridors.',
      'Escalate any settlement within +60 min predicted perimeter directly to Incident Commander (IC-NLG-01) or Operations Officer.',
      'Record formal APPROVE / MODIFY / REJECT decision with operator badge ID in the Response Plan Centre.',
    ],
  },
  {
    id: 'PROTO-EVIDENCE-05',
    code: 'FIELD-05',
    title: 'Field Photo, Location & Hazard Evidence Integrity',
    category: 'DOCUMENTATION',
    severity: 'MODERATE',
    summary: 'Standardizes field evidence capture for post-fire Afterburn analysis and control-room verification.',
    safetyRuleId: 'RULE-SAFE-04',
    version: 1,
    steps: [
      'Capture wide-angle flame front, smoke column drift direction, and adjacent fuel type when safe.',
      'Verify device SHA-256 hash generation is recorded locally before leaving scene.',
      'Add concise caption noting wind direction observed, ember spotting, and access road obstructions.',
    ],
  },
]
