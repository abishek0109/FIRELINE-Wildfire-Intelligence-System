import {
  FireCellState,
  GridCell,
  SimulationConfig,
  SimulationStepSnapshot,
} from '../types/fireline'
import { FUEL_META, GRID_SIZE, SIM_INTERVAL_MIN, TOTAL_CELLS } from './landscape'

export interface SimulationState {
  states: Uint8Array // FireCellState (0..3)
  burnAge: Uint8Array // Steps actively burning
  ignitionStep: Int16Array // -1 if never ignited, else step number
  step: number
  history: SimulationStepSnapshot[]
}

const NEIGHBORS: Array<[number, number, number]> = [
  [-1, 0, 1.0],
  [1, 0, 1.0],
  [0, -1, 1.0],
  [0, 1, 1.0],
  [-1, -1, 0.72],
  [-1, 1, 0.72],
  [1, -1, 0.72],
  [1, 1, 0.72],
]

// Deterministic pseudo-random helper so simulations are 100% reproducible
function detRand(step: number, r: number, c: number, nr: number, nc: number): number {
  const v = Math.sin(step * 91.7 + r * 37.3 + c * 17.9 + nr * 53.1 + nc * 11.7) * 43758.5453
  return v - Math.floor(v)
}

export function computeMetrics(states: Uint8Array, step: number): SimulationStepSnapshot {
  let active = 0
  let burned = 0
  let contained = 0
  let perimeterEdges = 0

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const idx = r * GRID_SIZE + c
      const st = states[idx]
      if (st === 1) active++
      else if (st === 2) burned++
      else if (st === 3) contained++

      if (st === 1 || st === 2) {
        // Count outer edges bordering unburned/contained cells
        if (r === 0 || (states[(r - 1) * GRID_SIZE + c] !== 1 && states[(r - 1) * GRID_SIZE + c] !== 2)) perimeterEdges++
        if (r === GRID_SIZE - 1 || (states[(r + 1) * GRID_SIZE + c] !== 1 && states[(r + 1) * GRID_SIZE + c] !== 2)) perimeterEdges++
        if (c === 0 || (states[r * GRID_SIZE + (c - 1)] !== 1 && states[r * GRID_SIZE + (c - 1)] !== 2)) perimeterEdges++
        if (c === GRID_SIZE - 1 || (states[r * GRID_SIZE + (c + 1)] !== 1 && states[r * GRID_SIZE + (c + 1)] !== 2)) perimeterEdges++
      }
    }
  }

  const totalAffected = active + burned + contained
  // Each cell = 100m x 100m = 1.0 ha, each edge = 0.1 km
  return {
    step,
    elapsedMin: step * SIM_INTERVAL_MIN,
    activeCells: active,
    burnedCells: burned,
    containedCells: contained,
    totalAffectedCells: totalAffected,
    burnedAreaHa: Number((active + burned + contained * 0.5).toFixed(1)),
    perimeterKm: Number((perimeterEdges * 0.1).toFixed(2)),
  }
}

export function createInitialSimulation(
  ignitionCells: Array<[number, number]>,
  _landscape: GridCell[]
): SimulationState {
  const states = new Uint8Array(TOTAL_CELLS)
  const burnAge = new Uint8Array(TOTAL_CELLS)
  const ignitionStep = new Int16Array(TOTAL_CELLS)
  ignitionStep.fill(-1)

  for (const [r, c] of ignitionCells) {
    if (r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE) {
      const idx = r * GRID_SIZE + c
      states[idx] = 1
      burnAge[idx] = 0
      ignitionStep[idx] = 0
    }
  }

  const snapshot = computeMetrics(states, 0)
  return {
    states,
    burnAge,
    ignitionStep,
    step: 0,
    history: [snapshot],
  }
}

/**
 * Deterministic Rothermel-inspired demonstration step rule (10-min interval).
 * Clearly documented as a demonstration cellular automata model, NOT a validated
 * physics engine or trained ML model.
 */
export function advanceSimulationStep(
  prev: SimulationState,
  landscape: GridCell[],
  config: SimulationConfig,
  suppressionZones?: Set<number>
): SimulationState {
  const states = new Uint8Array(prev.states)
  const burnAge = new Uint8Array(prev.burnAge)
  const ignitionStep = new Int16Array(prev.ignitionStep)
  const nextStep = prev.step + 1

  // Wind direction vector: windDirDeg is the direction wind is BLOWING TOWARD
  const windRad = ((config.windDirDeg - 90) * Math.PI) / 180
  const windVecC = Math.cos(windRad)
  const windVecR = Math.sin(windRad)

  const windFactorBase = Math.min(2.1, config.windSpeedKmh / 24)
  const moistureFactor = Math.max(0.28, 1.35 - (config.moisturePct / 100) * 1.45)
  const tempFactor = Math.max(0.75, 0.78 + (config.tempC - 18) * 0.022)
  const humidityFactor = Math.max(0.6, 1.25 - (config.humidityPct / 100) * 0.75)

  const newIgnitions: number[] = []

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const idx = r * GRID_SIZE + c
      if (prev.states[idx] !== 1) continue

      const src = landscape[idx]
      const fuelMeta = FUEL_META[src.fuelType]

      // Direct suppression action (for Optimised scenario or active containment)
      if (config.suppressionStrength > 0) {
        const isTargeted = !suppressionZones || suppressionZones.has(idx)
        const suppressChance =
          (isTargeted ? config.suppressionStrength * 0.42 : config.suppressionStrength * 0.14) +
          (src.isRoad ? 0.12 : 0)
        if (nextStep >= 2 && detRand(nextStep + 7, r, c, r, c) < suppressChance) {
          states[idx] = 3 // Contained
          continue
        }
      }

      // Advance burn age; transition to recently burned after duration
      burnAge[idx] = prev.burnAge[idx] + 1
      if (burnAge[idx] >= Math.max(2, fuelMeta.burnDurationSteps)) {
        states[idx] = 2
      }

      // Attempt spread to neighbors
      for (const [dr, dc, distWeight] of NEIGHBORS) {
        const nr = r + dr
        const nc = c + dc
        if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) continue
        const nIdx = nr * GRID_SIZE + nc
        if (prev.states[nIdx] !== 0) continue

        const dst = landscape[nIdx]
        if (dst.isWater) continue

        // Direction alignment with wind
        const len = Math.hypot(dr, dc)
        const alignment = (dr / len) * windVecR + (dc / len) * windVecC // -1..1
        const windBonus = Math.max(0.28, 1.0 + alignment * windFactorBase * 0.95)

        // Uphill spread bonus
        const elevDiff = dst.elevationM - src.elevationM
        const slopeBonus = Math.max(0.62, Math.min(1.85, 1.0 + elevDiff / 95))

        // Road acts as partial firebreak
        const roadPenalty = dst.isRoad ? 0.42 : 1.0

        // Cell fuel & moisture
        const dstFlam = FUEL_META[dst.fuelType].baseFlammability * config.fuelMultiplier
        const localMoistureDamp = Math.max(0.32, 1.25 - dst.moisture * 0.85)

        let spreadProb =
          0.26 *
          distWeight *
          dstFlam *
          localMoistureDamp *
          moistureFactor *
          tempFactor *
          humidityFactor *
          windBonus *
          slopeBonus *
          roadPenalty

        // Suppression buffer reduces spread into defended cells
        if (config.suppressionStrength > 0 && suppressionZones?.has(nIdx)) {
          spreadProb *= Math.max(0.15, 1 - config.suppressionStrength * 0.78)
        }

        // Clamp probability safely
        spreadProb = Math.min(0.95, Math.max(0, spreadProb))

        if (detRand(nextStep, r, c, nr, nc) < spreadProb) {
          newIgnitions.push(nIdx)
        }
      }
    }
  }

  for (const idx of newIgnitions) {
    if (states[idx] === 0) {
      states[idx] = 1
      burnAge[idx] = 0
      ignitionStep[idx] = nextStep
    }
  }

  const snapshot = computeMetrics(states, nextStep)
  return {
    states,
    burnAge,
    ignitionStep,
    step: nextStep,
    history: [...prev.history, snapshot],
  }
}

export function runForecastFromState(
  start: SimulationState,
  landscape: GridCell[],
  config: SimulationConfig,
  maxSteps = 6
): {
  arrivalMap: Int16Array // -1 unreached, 0..maxSteps*10 min
  snapshots: SimulationStepSnapshot[]
  finalStates: Uint8Array
} {
  let sim: SimulationState = {
    states: new Uint8Array(start.states),
    burnAge: new Uint8Array(start.burnAge),
    ignitionStep: new Int16Array(start.ignitionStep),
    step: 0,
    history: [computeMetrics(start.states, 0)],
  }

  const arrivalMap = new Int16Array(TOTAL_CELLS)
  arrivalMap.fill(-1)

  for (let i = 0; i < TOTAL_CELLS; i++) {
    if (sim.states[i] === 1 || sim.states[i] === 2) arrivalMap[i] = 0
  }

  for (let s = 1; s <= maxSteps; s++) {
    sim = advanceSimulationStep(sim, landscape, { ...config, suppressionStrength: 0 })
    for (let i = 0; i < TOTAL_CELLS; i++) {
      if (arrivalMap[i] === -1 && (sim.states[i] === 1 || sim.states[i] === 2)) {
        arrivalMap[i] = s * SIM_INTERVAL_MIN
      }
    }
  }

  return {
    arrivalMap,
    snapshots: sim.history,
    finalStates: sim.states,
  }
}

export function extractPerimeterCells(states: Uint8Array): Array<[number, number]> {
  const result: Array<[number, number]> = []
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const st = states[r * GRID_SIZE + c]
      if (st !== 1) continue
      const isEdge =
        r === 0 ||
        r === GRID_SIZE - 1 ||
        c === 0 ||
        c === GRID_SIZE - 1 ||
        states[(r - 1) * GRID_SIZE + c] === 0 ||
        states[(r + 1) * GRID_SIZE + c] === 0 ||
        states[r * GRID_SIZE + (c - 1)] === 0 ||
        states[r * GRID_SIZE + (c + 1)] === 0
      if (isEdge) result.push([r, c])
    }
  }
  return result
}

export function compassDirectionLabel(deg: number): string {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
  const idx = Math.round(((deg % 360) + 360) % 360 / 22.5) % 16
  return dirs[idx]
}

export function fireStateLabel(state: FireCellState): string {
  switch (state) {
    case 0:
      return 'Unburned'
    case 1:
      return 'Active Fire'
    case 2:
      return 'Recently Burned'
    case 3:
      return 'Contained / Suppressed'
  }
}
