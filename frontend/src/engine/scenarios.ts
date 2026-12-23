import {
  GridCell,
  ScenarioComparisonResult,
  SimulationConfig,
  SimulationScenario,
  VulnerableAsset,
} from '../types/fireline'
import { GRID_SIZE } from './landscape'
import { advanceSimulationStep, createInitialSimulation } from './simulator'
import processedResources from '../data/processedResources.json'

export const DEMO_SCENARIOS: SimulationScenario[] = [
  {
    id: 'scen-dry-gust',
    name: 'Dry NE Ridge Windstorm',
    description: 'High-speed dry wind pushing fire across Eucalyptus & pine plantations toward eastern foothills.',
    ignitionRow: 28,
    ignitionCol: 24,
    config: {
      windSpeedKmh: 32,
      windDirDeg: 68, // blowing ENE
      moisturePct: 19,
      fuelMultiplier: 1.15,
      tempC: 31,
      humidityPct: 24,
      suppressionStrength: 0,
    },
  },
  {
    id: 'scen-shola-threat',
    name: 'Shola Sanctuary Encroachment',
    description: 'Upslope ignition near protected montane grassland threatening ecological Shola reserve.',
    ignitionRow: 22,
    ignitionCol: 20,
    config: {
      windSpeedKmh: 24,
      windDirDeg: 320, // blowing NW
      moisturePct: 23,
      fuelMultiplier: 1.05,
      tempC: 28,
      humidityPct: 30,
      suppressionStrength: 0,
    },
  },
  {
    id: 'scen-valley-moderate',
    name: 'Moderate Valley Inversion',
    description: 'Lower wind speeds with elevated humidity — ideal for comparing rapid hand-crew containment.',
    ignitionRow: 36,
    ignitionCol: 30,
    config: {
      windSpeedKmh: 14,
      windDirDeg: 135, // blowing SE
      moisturePct: 34,
      fuelMultiplier: 0.95,
      tempC: 24,
      humidityPct: 45,
      suppressionStrength: 0,
    },
  },
  {
    id: 'scen-dual-ignition',
    name: 'Extreme Drought Spot-Fires',
    description: 'Severe low-moisture scenario stressing water supply, access roads, and multi-unit dispatch.',
    ignitionRow: 32,
    ignitionCol: 27,
    config: {
      windSpeedKmh: 40,
      windDirDeg: 95, // blowing E
      moisturePct: 14,
      fuelMultiplier: 1.25,
      tempC: 34,
      humidityPct: 19,
      suppressionStrength: 0,
    },
  },
]

function buildSuppressionRing(centerR: number, centerC: number, radiusMin: number, radiusMax: number): Set<number> {
  const set = new Set<number>()
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const d = Math.hypot(r - centerR, c - centerC)
      if (d >= radiusMin && d <= radiusMax) {
        set.add(r * GRID_SIZE + c)
      }
    }
  }
  return set
}

export function runScenarioComparison(
  incidentId: string,
  scenario: SimulationScenario,
  landscape: GridCell[],
  assets: VulnerableAsset[],
  steps = 12
): ScenarioComparisonResult {
  const ignitionCells: Array<[number, number]> = [[scenario.ignitionRow, scenario.ignitionCol]]
  if (scenario.id === 'scen-dual-ignition') {
    ignitionCells.push([scenario.ignitionRow - 4, scenario.ignitionCol + 5])
  }

  const baseConfig: SimulationConfig = {
    ...scenario.config,
    suppressionStrength: 0,
    scenarioId: scenario.id,
  }

  const optConfig: SimulationConfig = {
    ...scenario.config,
    suppressionStrength: 0.72,
    scenarioId: scenario.id,
  }

  let baseSim = createInitialSimulation(ignitionCells, landscape)
  let optSim = createInitialSimulation(ignitionCells, landscape)
  const defendedZone = buildSuppressionRing(scenario.ignitionRow, scenario.ignitionCol, 1, 7)

  let baseContainStep: number | null = null
  let optContainStep: number | null = null

  for (let s = 1; s <= steps; s++) {
    baseSim = advanceSimulationStep(baseSim, landscape, baseConfig)
    optSim = advanceSimulationStep(optSim, landscape, optConfig, defendedZone)

    const bLast = baseSim.history[baseSim.history.length - 1]
    const oLast = optSim.history[optSim.history.length - 1]
    if (baseContainStep === null && bLast.activeCells === 0) baseContainStep = s
    if (optContainStep === null && oLast.activeCells === 0) optContainStep = s
  }

  const baseFinal = baseSim.history[baseSim.history.length - 1]
  const optFinal = optSim.history[optSim.history.length - 1]

  const countProtected = (states: Uint8Array) => {
    let safe = 0
    for (const a of assets) {
      let impacted = false
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const rr = a.gridRow + dr
          const cc = a.gridCol + dc
          if (rr >= 0 && rr < GRID_SIZE && cc >= 0 && cc < GRID_SIZE) {
            if (states[rr * GRID_SIZE + cc] === 1 || states[rr * GRID_SIZE + cc] === 2) {
              impacted = true
            }
          }
        }
      }
      if (!impacted) safe++
    }
    return safe
  }

  const baseProtected = countProtected(baseSim.states)
  const optProtected = countProtected(optSim.states)
  const totalAssets = Math.max(1, assets.length)

  const baseProtPct = Number(((baseProtected / totalAssets) * 100).toFixed(1))
  const optProtPct = Number(((optProtected / totalAssets) * 100).toFixed(1))

  // Compute resource metrics deterministically from core_reference/resources.csv & actual cells contained
  const fleet = (processedResources as { units: Array<{ startRow: number; startCol: number; capacityCells: number }> }).units
  const baseResources = 0
  const optResources = fleet.length
  const baseWater = 0
  // Planning estimate: 1.8 kL per contained 100m x 100m cell
  const optWater = Number((optFinal.containedCells * 1.8).toFixed(1))
  const baseTravel = 0
  const optTravel = Number(
    fleet
      .reduce(
        (sum, u) => sum + Math.hypot(u.startRow - scenario.ignitionRow, u.startCol - scenario.ignitionCol) * 0.1,
        0
      )
      .toFixed(1)
  )

  const reductionPct =
    baseFinal.burnedAreaHa > 0
      ? Number((((baseFinal.burnedAreaHa - optFinal.burnedAreaHa) / baseFinal.burnedAreaHa) * 100).toFixed(1))
      : 0

  return {
    incidentId,
    scenarioName: scenario.name,
    generatedAt: new Date().toISOString(),
    stepsSimulated: steps,
    initialConditions: {
      windSpeedKmh: scenario.config.windSpeedKmh,
      windDirDeg: scenario.config.windDirDeg,
      moisturePct: scenario.config.moisturePct,
      fuelMultiplier: scenario.config.fuelMultiplier,
      tempC: scenario.config.tempC,
      humidityPct: scenario.config.humidityPct,
    },
    baseline: {
      label: 'Scenario A: Baseline (No Additional Intervention)',
      burnedAreaHa: baseFinal.burnedAreaHa,
      containmentStep: baseContainStep,
      containmentTimeMin: baseContainStep !== null ? baseContainStep * 10 : null,
      waterUsedKL: baseWater,
      travelDistanceKm: baseTravel,
      resourcesUsed: baseResources,
      protectedAssetsCount: baseProtected,
      totalAssetsCount: totalAssets,
      protectionEffectivenessPct: baseProtPct,
      timeline: baseSim.history,
    },
    optimised: {
      label: 'Scenario B: Optimised (Proposed Resource Allocation)',
      burnedAreaHa: optFinal.burnedAreaHa,
      containmentStep: optContainStep,
      containmentTimeMin: optContainStep !== null ? optContainStep * 10 : null,
      waterUsedKL: optWater,
      travelDistanceKm: optTravel,
      resourcesUsed: optResources,
      protectedAssetsCount: optProtected,
      totalAssetsCount: totalAssets,
      protectionEffectivenessPct: optProtPct,
      timeline: optSim.history,
    },
    deltas: {
      burnedAreaReductionPct: reductionPct,
      containmentTimeSavedMin:
        baseContainStep !== null && optContainStep !== null
          ? (baseContainStep - optContainStep) * 10
          : optContainStep !== null
            ? steps * 10 - optContainStep * 10
            : null,
      waterDeltaKL: Number((optWater - baseWater).toFixed(1)),
      protectionGainPts: Number((optProtPct - baseProtPct).toFixed(1)),
    },
  }
}
