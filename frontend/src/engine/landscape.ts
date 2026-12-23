import { FuelType, GridCell } from '../types/fireline'
import processedTerrain from '../data/processedTerrain.json'

export const GRID_SIZE = 64
export const CELL_SIZE_M = 100 // 100m x 100m = 1 hectare per cell
export const SIM_INTERVAL_MIN = 10
export const TOTAL_CELLS = GRID_SIZE * GRID_SIZE

// Center around synthetic Nilgiris / Ooty demonstration sector (6.4 km x 6.4 km)
export const SECTOR_CENTER_LAT = 11.4102
export const SECTOR_CENTER_LON = 76.6950
export const LAT_STEP = 0.000904 // ~100m in latitude
export const LON_STEP = 0.000922 // ~100m in longitude at ~11.4°N

export const SECTOR_BOUNDS: [[number, number], [number, number]] = [
  [SECTOR_CENTER_LAT - (GRID_SIZE / 2) * LAT_STEP, SECTOR_CENTER_LON - (GRID_SIZE / 2) * LON_STEP],
  [SECTOR_CENTER_LAT + (GRID_SIZE / 2) * LAT_STEP, SECTOR_CENTER_LON + (GRID_SIZE / 2) * LON_STEP],
]

export function cellToLatLon(row: number, col: number): [number, number] {
  const lat = SECTOR_BOUNDS[1][0] - (row + 0.5) * LAT_STEP
  const lon = SECTOR_BOUNDS[0][1] + (col + 0.5) * LON_STEP
  return [Number(lat.toFixed(6)), Number(lon.toFixed(6))]
}

export function latLonToCell(lat: number, lon: number): [number, number] {
  const row = Math.floor((SECTOR_BOUNDS[1][0] - lat) / LAT_STEP)
  const col = Math.floor((lon - SECTOR_BOUNDS[0][1]) / LON_STEP)
  return [Math.max(0, Math.min(GRID_SIZE - 1, row)), Math.max(0, Math.min(GRID_SIZE - 1, col))]
}

export const FUEL_META: Record<
  FuelType,
  { label: string; color: string; baseFlammability: number; burnDurationSteps: number }
> = {
  SHOLA_FOREST: {
    label: 'Shola Montane Forest',
    color: '#1F5F4A',
    baseFlammability: 0.48,
    burnDurationSteps: 5,
  },
  EUCALYPTUS_PLANTATION: {
    label: 'Eucalyptus Plantation',
    color: '#3B6E4C',
    baseFlammability: 0.92,
    burnDurationSteps: 4,
  },
  MONTANE_GRASSLAND: {
    label: 'Montane Grassland',
    color: '#738547',
    baseFlammability: 0.85,
    burnDurationSteps: 2,
  },
  PINE_THICKET: {
    label: 'Pine Thicket',
    color: '#2B5B46',
    baseFlammability: 0.88,
    burnDurationSteps: 4,
  },
  TEA_ESTATE: {
    label: 'Tea Estate',
    color: '#3D7A5A',
    baseFlammability: 0.42,
    burnDurationSteps: 3,
  },
  SCRUB_MIXED: {
    label: 'Dry Mixed Scrub',
    color: '#7D6A44',
    baseFlammability: 0.78,
    burnDurationSteps: 3,
  },
  WATER_BODY: {
    label: 'Water Body / Stream',
    color: '#1A5E8A',
    baseFlammability: 0.0,
    burnDurationSteps: 0,
  },
  ROCK_BARREN: {
    label: 'Rocky Outcrop',
    color: '#4F5965',
    baseFlammability: 0.05,
    burnDurationSteps: 1,
  },
  SETTLEMENT: {
    label: 'Settlement / Built-up',
    color: '#8E6B5B',
    baseFlammability: 0.25,
    burnDurationSteps: 3,
  },
}

const SETTLEMENT_CENTERS: Array<{ r: number; c: number; radius: number }> = [
  { r: 16, c: 46, radius: 2.6 }, // Kothagiri Ridge Hamlet (demo)
  { r: 44, c: 18, radius: 2.8 }, // Coonoor Valley Colony (demo)
  { r: 30, c: 54, radius: 2.2 }, // Doddabetta Foothill Post (demo)
  { r: 52, c: 44, radius: 2.0 }, // Emerald Checkpost (demo)
]

function isRoadCell(r: number, c: number): boolean {
  // Primary east-west ridge corridor
  const ewRoad = Math.round(30 + Math.sin(c * 0.14) * 5 + Math.cos(c * 0.06) * 2.5)
  if (Math.abs(r - ewRoad) === 0) return true
  // North-south valley highway
  const nsRoad = Math.round(24 + Math.sin(r * 0.13) * 6)
  if (Math.abs(c - nsRoad) === 0) return true
  // Eastern access spur linking settlements
  const eastSpur = Math.round(46 + Math.sin((r - 16) * 0.11) * 4)
  if (r >= 15 && r <= 53 && Math.abs(c - eastSpur) === 0) return true
  // Southwestern watchtower track
  if (r >= 30 && r <= 48 && Math.abs(c - Math.round(18 - (r - 30) * 0.15)) === 0) return true
  return false
}

function isWaterCell(r: number, c: number): boolean {
  // Synthetic reservoir in the southwest
  const dRes1 = Math.hypot((r - 49) * 1.1, (c - 10) * 0.85)
  if (dRes1 < 3.4) return true
  // Synthetic upper lake in the north
  const dRes2 = Math.hypot((r - 10) * 1.2, (c - 22) * 0.9)
  if (dRes2 < 2.8) return true
  // Meandering mountain stream
  const streamCol = Math.round(34 + Math.sin(r * 0.16) * 6.5)
  if (r >= 8 && r <= 56 && Math.abs(c - streamCol) <= 0 && !(r % 13 === 0)) return true
  // Check dam pocket
  const dDam = Math.hypot(r - 37, c - 36)
  if (dDam < 1.8) return true
  return false
}

function isSettlementCell(r: number, c: number): boolean {
  return SETTLEMENT_CENTERS.some((s) => Math.hypot(r - s.r, c - s.c) <= s.radius)
}

function isProtectedZoneCell(r: number, c: number): boolean {
  const d1 = Math.hypot(r - 14, c - 14)
  const d2 = Math.hypot(r - 24, c - 39)
  return d1 < 9.5 || d2 < 5.5
}

interface ProcessedTerrainBundle {
  elevationM: number[]
  slopeDeg: number[]
  aspectDeg: number[]
  fuelDensity: number[]
  fuelMoisture: number[]
  landCover: string[]
  burnable: number[]
  imputedMask: number[]
}

const LAND_COVER_TO_FUEL: Record<string, FuelType> = {
  forest: 'SHOLA_FOREST',
  grass: 'MONTANE_GRASSLAND',
  shrub: 'SCRUB_MIXED',
  rock: 'ROCK_BARREN',
}

/**
 * Generates the canonical 64×64 grid grounded in the REAL processed official
 * benchmark dataset (`core_reference/terrain.csv` -> `processedTerrain.json`).
 * Preserves road/settlement/water tactical overlays for interactive visualization
 * while keeping elevation, slope, aspect, fuel density, fuel moisture, rock barriers
 * and imputation flags faithful to the official 64×64 dataset.
 */
export function generateDemoLandscape(): GridCell[] {
  const pt = processedTerrain as ProcessedTerrainBundle
  const hasReal = pt && Array.isArray(pt.elevationM) && pt.elevationM.length === TOTAL_CELLS

  const cells: GridCell[] = new Array(TOTAL_CELLS)

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const idx = r * GRID_SIZE + c
      const [lat, lon] = cellToLatLon(r, c)

      const elev = hasReal ? Math.round(pt.elevationM[idx]) : 1900
      const slopeDeg = hasReal ? Number(pt.slopeDeg[idx].toFixed(1)) : 8
      const aspectDeg = hasReal ? Math.round(pt.aspectDeg[idx]) : 0
      const realFuelDens = hasReal ? Number(pt.fuelDensity[idx].toFixed(2)) : 0.65
      const realMoist = hasReal ? Number(pt.fuelMoisture[idx].toFixed(2)) : 0.22
      const realCover = hasReal ? pt.landCover[idx].toLowerCase() : 'forest'
      const isBurnable = hasReal ? pt.burnable[idx] === 1 : true
      const isImputed = hasReal ? pt.imputedMask[idx] === 1 : false

      const settlement = isSettlementCell(r, c)
      const road = isRoadCell(r, c)
      const protectedZone = isProtectedZoneCell(r, c)
      const water = !isBurnable && realCover !== 'rock' ? true : isWaterCell(r, c) && realCover !== 'forest'

      let fuelType: FuelType = LAND_COVER_TO_FUEL[realCover] ?? 'SCRUB_MIXED'
      if (!isBurnable || realCover === 'rock') {
        fuelType = 'ROCK_BARREN'
      } else if (water) {
        fuelType = 'WATER_BODY'
      } else if (settlement) {
        fuelType = 'SETTLEMENT'
      } else if (realCover === 'forest' && realFuelDens >= 0.72) {
        fuelType = 'EUCALYPTUS_PLANTATION'
      } else if (realCover === 'forest' && elev >= 2050) {
        fuelType = 'SHOLA_FOREST'
      } else if (realCover === 'forest') {
        fuelType = 'PINE_THICKET'
      }

      const windExposure = Number(
        Math.max(0.15, Math.min(1.0, ((elev - 1480) / 860) * 0.62 + (slopeDeg / 45) * 0.38)).toFixed(2)
      )
      const tempC = Number((29.5 - (elev - 1480) * 0.0062 + (1 - realMoist) * 2.2).toFixed(1))
      const humidityPct = Math.round(Math.max(18, Math.min(92, 22 + realMoist * 68)))

      const baseFlam = FUEL_META[fuelType].baseFlammability
      const ignitionRisk =
        !isBurnable || water
          ? 0
          : Number(
              Math.max(
                0.02,
                Math.min(
                  0.99,
                  realFuelDens * 0.42 +
                    baseFlam * 0.16 +
                    (1 - realMoist) * 0.28 +
                    windExposure * 0.09 +
                    Math.min(1, slopeDeg / 35) * 0.05
                )
              ).toFixed(2)
            )

      cells[idx] = {
        row: r,
        col: c,
        lat,
        lon,
        elevationM: elev,
        slopeDeg,
        aspectDeg,
        vegetationDensity: realFuelDens,
        fuelType,
        fuelLoad: realFuelDens,
        moisture: realMoist,
        windExposure,
        tempC,
        humidityPct,
        ignitionRisk,
        isRoad: road,
        isWater: water,
        isSettlement: settlement,
        isProtectedZone: protectedZone,
        dataSource: hasReal ? (isImputed ? 'CACHED' : 'CACHED') : 'SIMULATED',
        freshnessLabel: hasReal
          ? isImputed
            ? 'Official terrain.csv (land-cover median imputed)'
            : 'Official core_reference/terrain.csv (64×64 cleaned)'
          : 'Synthetic demo landscape · Local',
      }
    }
  }

  return cells
}

// Singleton landscape cache for fast offline rendering
let cachedLandscape: GridCell[] | null = null
export function getDemoLandscape(): GridCell[] {
  if (!cachedLandscape) {
    cachedLandscape = generateDemoLandscape()
  }
  return cachedLandscape
}
