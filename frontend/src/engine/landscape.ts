import { FuelType, GridCell } from '../types/fireline'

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

function hash2d(r: number, c: number, seed = 42): number {
  const x = Math.sin(r * 127.1 + c * 311.7 + seed * 74.7) * 43758.5453123
  return x - Math.floor(x)
}

function smoothNoise(r: number, c: number, scale: number, seed = 42): number {
  const rs = r / scale
  const cs = c / scale
  const r0 = Math.floor(rs)
  const c0 = Math.floor(cs)
  const fr = rs - r0
  const fc = cs - c0
  const u = fr * fr * (3 - 2 * fr)
  const v = fc * fc * (3 - 2 * fc)

  const a = hash2d(r0, c0, seed)
  const b = hash2d(r0, c0 + 1, seed)
  const d = hash2d(r0 + 1, c0, seed)
  const e = hash2d(r0 + 1, c0 + 1, seed)

  return a * (1 - u) * (1 - v) + b * (1 - u) * v + d * u * (1 - v) + e * u * v
}

function fbm(r: number, c: number, seed = 101): number {
  return (
    smoothNoise(r, c, 24, seed) * 0.52 +
    smoothNoise(r, c, 12, seed + 17) * 0.28 +
    smoothNoise(r, c, 6, seed + 31) * 0.14 +
    smoothNoise(r, c, 3, seed + 53) * 0.06
  )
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

export function generateDemoLandscape(): GridCell[] {
  const heights: number[][] = Array.from({ length: GRID_SIZE }, () => new Array(GRID_SIZE).fill(0))

  // Two prominent ridge crests (NW & SE) + valley trough
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const n = fbm(r, c, 101)
      const ridge1 = Math.exp(-((r - 18) ** 2 + (c - 20) ** 2) / 520) * 440
      const ridge2 = Math.exp(-((r - 40) ** 2 + (c - 42) ** 2) / 460) * 390
      const valley = Math.exp(-((r - 48) ** 2 + (c - 12) ** 2) / 360) * -220
      const elev = 1820 + n * 410 + ridge1 + ridge2 + valley
      heights[r][c] = Math.round(elev)
    }
  }

  const cells: GridCell[] = new Array(TOTAL_CELLS)

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const [lat, lon] = cellToLatLon(r, c)
      const elev = heights[r][c]

      // Central difference slope & aspect
      const dzdx = (heights[r][Math.min(GRID_SIZE - 1, c + 1)] - heights[r][Math.max(0, c - 1)]) / (2 * CELL_SIZE_M)
      const dzdy = (heights[Math.min(GRID_SIZE - 1, r + 1)][c] - heights[Math.max(0, r - 1)][c]) / (2 * CELL_SIZE_M)
      const slopeRad = Math.atan(Math.hypot(dzdx, dzdy))
      const slopeDeg = Number(((slopeRad * 180) / Math.PI).toFixed(1))
      const aspectDeg = Number((((Math.atan2(dzdy, -dzdx) * 180) / Math.PI) + 360) % 360)

      const water = isWaterCell(r, c)
      const settlement = !water && isSettlementCell(r, c)
      const road = !water && isRoadCell(r, c)
      const protectedZone = isProtectedZoneCell(r, c)

      const vegNoise = fbm(r, c, 211)
      const moistNoise = fbm(r, c, 307)

      let fuelType: FuelType
      let vegDensity = Math.min(1, Math.max(0.08, 0.25 + vegNoise * 0.72))
      let fuelLoad = vegDensity

      if (water) {
        fuelType = 'WATER_BODY'
        vegDensity = 0.0
        fuelLoad = 0.0
      } else if (settlement) {
        fuelType = 'SETTLEMENT'
        vegDensity = 0.18
        fuelLoad = 0.24
      } else if (elev > 2430 && vegNoise < 0.45) {
        fuelType = 'ROCK_BARREN'
        vegDensity = 0.09
        fuelLoad = 0.08
      } else if (protectedZone && elev > 2050) {
        fuelType = vegNoise > 0.46 ? 'SHOLA_FOREST' : 'MONTANE_GRASSLAND'
        fuelLoad = fuelType === 'SHOLA_FOREST' ? 0.68 : 0.82
      } else if (r >= 22 && r <= 42 && c >= 14 && c <= 34 && vegNoise > 0.36) {
        fuelType = vegNoise > 0.56 ? 'EUCALYPTUS_PLANTATION' : 'PINE_THICKET'
        fuelLoad = 0.9
      } else if (c >= 42 && vegNoise > 0.42) {
        fuelType = 'TEA_ESTATE'
        fuelLoad = 0.42
      } else if (vegNoise > 0.6) {
        fuelType = 'PINE_THICKET'
        fuelLoad = 0.82
      } else if (vegNoise > 0.42) {
        fuelType = 'MONTANE_GRASSLAND'
        fuelLoad = 0.76
      } else {
        fuelType = 'SCRUB_MIXED'
        fuelLoad = 0.72
      }

      // Higher moisture near streams/reservoirs and shaded high elevation
      const nearWater =
        Math.hypot(r - 49, c - 10) < 9 ||
        Math.hypot(r - 10, c - 22) < 8 ||
        Math.abs(c - (34 + Math.sin(r * 0.16) * 6.5)) < 4

      let moisture = 0.18 + moistNoise * 0.36 + (nearWater ? 0.26 : 0) + (elev > 2280 ? 0.08 : 0)
      if (fuelType === 'EUCALYPTUS_PLANTATION' || fuelType === 'SCRUB_MIXED') moisture -= 0.1
      if (water) moisture = 1.0
      moisture = Number(Math.max(0.08, Math.min(1.0, moisture)).toFixed(2))

      // Wind exposure peaks on ridge crests & open slopes
      const windExposure = Number(
        Math.max(0.15, Math.min(1.0, (elev - 1750) / 800 * 0.62 + (slopeDeg / 45) * 0.3 + smoothNoise(r, c, 10, 88) * 0.2)).toFixed(2)
      )

      const tempC = Number((29.5 - (elev - 1750) * 0.0062 + (1 - moisture) * 2.4).toFixed(1))
      const humidityPct = Math.round(Math.max(18, Math.min(92, 24 + moisture * 60)))

      const baseFlam = FUEL_META[fuelType].baseFlammability
      const ignitionRisk = water
        ? 0
        : Number(
            Math.max(
              0.02,
              Math.min(
                0.99,
                baseFlam * 0.42 +
                  (1 - moisture) * 0.3 +
                  windExposure * 0.18 +
                  Math.min(1, slopeDeg / 35) * 0.1
              )
            ).toFixed(2)
          )

      cells[r * GRID_SIZE + c] = {
        row: r,
        col: c,
        lat,
        lon,
        elevationM: elev,
        slopeDeg,
        aspectDeg: Math.round(aspectDeg),
        vegetationDensity: Number(vegDensity.toFixed(2)),
        fuelType,
        fuelLoad: Number(fuelLoad.toFixed(2)),
        moisture,
        windExposure,
        tempC,
        humidityPct,
        ignitionRisk,
        isRoad: road,
        isWater: water,
        isSettlement: settlement,
        isProtectedZone: protectedZone,
        dataSource: 'SIMULATED',
        freshnessLabel: 'Synthetic demo landscape · Local',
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
