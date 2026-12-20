import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react'
import { ForestLayer, GridCell, ResponseUnit, VulnerableAsset, WaterSource } from '../../types/fireline'
import { FUEL_META, GRID_SIZE } from '../../engine/landscape'

interface GridCanvas64Props {
  landscape: GridCell[]
  layer: ForestLayer
  fireStates?: Uint8Array
  arrivalMap?: Int16Array
  forecastHorizonMin?: number
  selectedCell?: [number, number] | null
  onSelectCell?: (row: number, col: number) => void
  units?: ResponseUnit[]
  waterSources?: WaterSource[]
  assets?: VulnerableAsset[]
  windDirDeg?: number
  windSpeedKmh?: number
  mode?: 'inspect' | 'ignite'
  height?: number
  showLegend?: boolean
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const num = parseInt(clean, 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function lerpColor(c1: [number, number, number], c2: [number, number, number], t: number): string {
  const k = Math.max(0, Math.min(1, t))
  const r = Math.round(c1[0] + (c2[0] - c1[0]) * k)
  const g = Math.round(c1[1] + (c2[1] - c1[1]) * k)
  const b = Math.round(c1[2] + (c2[2] - c1[2]) * k)
  return `rgb(${r},${g},${b})`
}

function colorForCell(
  cell: GridCell,
  layer: ForestLayer,
  fireState: number,
  arrivalMin: number,
  horizonMin: number
): string {
  if (layer === 'perimeter') {
    if (fireState === 1) return '#DC2626'
    if (fireState === 2) return '#6B3D35'
    if (fireState === 3) return '#1F6B4E'
    if (cell.isWater) return '#3B82C4'
    if (cell.isRoad) return '#8B9A93'
    if (cell.isSettlement) return '#B87A4F'
    return cell.ignitionRisk > 0.72 ? '#D9DDD5' : '#E6ECE7'
  }

  if (layer === 'predicted') {
    if (fireState === 1) return '#DC2626'
    if (fireState === 2) return '#7C3E35'
    if (fireState === 3) return '#1F6B4E'
    if (arrivalMin >= 0 && arrivalMin <= horizonMin) {
      const k = arrivalMin / Math.max(10, horizonMin)
      if (k <= 0.34) return '#EA580C'
      if (k <= 0.67) return '#F59E0B'
      return '#FCD34D'
    }
    if (cell.isWater) return '#5B9BD5'
    if (cell.isRoad) return '#9AA8A1'
    return '#E8EEE9'
  }

  if (layer === 'resources' || layer === 'terrain') {
    if (fireState === 1) return '#DC2626'
    if (fireState === 2) return '#7C3E35'
    if (fireState === 3) return '#1F6B4E'
  }

  switch (layer) {
    case 'terrain': {
      const base = hexToRgb(FUEL_META[cell.fuelType].color)
      const shade = 0.85 + ((cell.elevationM - 1750) / 850) * 0.45
      if (cell.isRoad) return '#B0BCB5'
      return `rgb(${Math.min(245, Math.round(base[0] * shade))},${Math.min(245, Math.round(base[1] * shade))},${Math.min(245, Math.round(base[2] * shade))})`
    }
    case 'elevation': {
      const t = (cell.elevationM - 1750) / 820
      if (t < 0.35) return lerpColor([207, 232, 222], [116, 179, 146], t / 0.35)
      if (t < 0.7) return lerpColor([116, 179, 146], [198, 180, 118], (t - 0.35) / 0.35)
      return lerpColor([198, 180, 118], [134, 108, 84], (t - 0.7) / 0.3)
    }
    case 'slope': {
      const t = Math.min(1, cell.slopeDeg / 38)
      return lerpColor([228, 238, 231], [217, 107, 39], t)
    }
    case 'vegetation': {
      if (cell.isWater) return '#4A90C9'
      return lerpColor([228, 233, 226], [26, 107, 74], cell.vegetationDensity)
    }
    case 'fuel': {
      return FUEL_META[cell.fuelType].color
    }
    case 'moisture': {
      if (cell.isWater) return '#2563EB'
      return lerpColor([217, 119, 6], [96, 165, 250], cell.moisture)
    }
    case 'wind': {
      return lerpColor([226, 237, 245], [37, 99, 235], cell.windExposure)
    }
    case 'weather': {
      const t = (cell.tempC - 21) / 14
      return lerpColor([96, 165, 250], [234, 88, 12], t)
    }
    case 'ignition': {
      if (cell.isWater) return '#4A90C9'
      if (cell.ignitionRisk < 0.4) return lerpColor([180, 228, 200], [245, 190, 65], cell.ignitionRisk / 0.4)
      return lerpColor([245, 190, 65], [220, 38, 38], (cell.ignitionRisk - 0.4) / 0.6)
    }
    case 'resources': {
      if (cell.isWater) return '#3B82C4'
      if (cell.isRoad) return '#8B9A93'
      if (cell.isSettlement) return '#D99B66'
      if (cell.isProtectedZone) return '#B8DEC8'
      return '#E8EEEA'
    }
    default:
      return '#E8EEEA'
  }
}

export function GridCanvas64({
  landscape,
  layer,
  fireStates,
  arrivalMap,
  forecastHorizonMin = 60,
  selectedCell,
  onSelectCell,
  units = [],
  waterSources = [],
  assets = [],
  windDirDeg = 68,
  windSpeedKmh = 28,
  mode = 'inspect',
  height = 500,
  showLegend = true,
}: GridCanvas64Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef({ startX: 0, startY: 0, origX: 0, origY: 0, moved: false })
  const [hoverCell, setHoverCell] = useState<[number, number] | null>(null)

  const basePx = 640

  const renderGrid = useMemo(() => {
    return () => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const cellPx = basePx / GRID_SIZE

      ctx.clearRect(0, 0, basePx, basePx)

      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          const idx = r * GRID_SIZE + c
          const cell = landscape[idx]
          const fs = fireStates ? fireStates[idx] : 0
          const arr = arrivalMap ? arrivalMap[idx] : -1
          ctx.fillStyle = colorForCell(cell, layer, fs, arr, forecastHorizonMin)
          ctx.fillRect(c * cellPx, r * cellPx, cellPx + 0.4, cellPx + 0.4)

          if (cell.isProtectedZone && (layer === 'terrain' || layer === 'resources')) {
            ctx.fillStyle = 'rgba(31, 107, 78, 0.14)'
            ctx.fillRect(c * cellPx, r * cellPx, cellPx, cellPx)
          }

          if (cell.isRoad && layer !== 'wind' && layer !== 'moisture' && layer !== 'weather') {
            ctx.fillStyle = 'rgba(40, 62, 54, 0.25)'
            ctx.fillRect(c * cellPx, r * cellPx, cellPx, cellPx)
          }
        }
      }

      // Crisp 8x8 sector gridlines
      ctx.strokeStyle = 'rgba(16, 43, 36, 0.14)'
      ctx.lineWidth = 0.8
      for (let i = 0; i <= GRID_SIZE; i += 8) {
        const p = i * cellPx
        ctx.beginPath()
        ctx.moveTo(p, 0)
        ctx.lineTo(p, basePx)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(0, p)
        ctx.lineTo(basePx, p)
        ctx.stroke()
      }

      // Wind vector arrows
      if (layer === 'wind' || layer === 'predicted' || layer === 'perimeter') {
        const rad = ((windDirDeg - 90) * Math.PI) / 180
        const len = 10 + Math.min(14, windSpeedKmh * 0.28)
        ctx.strokeStyle = layer === 'wind' ? 'rgba(16, 43, 36, 0.72)' : 'rgba(37, 99, 235, 0.5)'
        ctx.lineWidth = 1.4
        for (let r = 8; r < GRID_SIZE; r += 12) {
          for (let c = 8; c < GRID_SIZE; c += 12) {
            const x = (c + 0.5) * cellPx
            const y = (r + 0.5) * cellPx
            const tx = x + Math.cos(rad) * len
            const ty = y + Math.sin(rad) * len
            ctx.beginPath()
            ctx.moveTo(x - Math.cos(rad) * (len * 0.35), y - Math.sin(rad) * (len * 0.35))
            ctx.lineTo(tx, ty)
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(tx, ty)
            ctx.lineTo(tx - Math.cos(rad - 0.5) * 4.5, ty - Math.sin(rad - 0.5) * 4.5)
            ctx.moveTo(tx, ty)
            ctx.lineTo(tx - Math.cos(rad + 0.5) * 4.5, ty - Math.sin(rad + 0.5) * 4.5)
            ctx.stroke()
          }
        }
      }

      if (layer === 'resources' || layer === 'terrain' || layer === 'perimeter' || layer === 'predicted') {
        for (const ws of waterSources) {
          const x = (ws.gridCol + 0.5) * cellPx
          const y = (ws.gridRow + 0.5) * cellPx
          ctx.fillStyle = '#2563EB'
          ctx.beginPath()
          ctx.arc(x, y, 5, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = '#FFFFFF'
          ctx.lineWidth = 1.6
          ctx.stroke()
        }

        for (const a of assets) {
          if (a.category !== 'SETTLEMENT' && a.category !== 'UTILITY') continue
          const x = (a.gridCol + 0.5) * cellPx
          const y = (a.gridRow + 0.5) * cellPx
          ctx.fillStyle = a.exposureLevel === 'CRITICAL' ? '#DC2626' : '#C27803'
          ctx.fillRect(x - 4.5, y - 4.5, 9, 9)
          ctx.strokeStyle = '#FFFFFF'
          ctx.lineWidth = 1.3
          ctx.strokeRect(x - 4.5, y - 4.5, 9, 9)
        }

        for (const u of units) {
          const x = (u.gridCol + 0.5) * cellPx
          const y = (u.gridRow + 0.5) * cellPx
          ctx.fillStyle = u.status === 'DEPLOYED' ? '#EA580C' : u.status === 'MAINTENANCE' ? '#64748B' : '#1F6B4E'
          ctx.beginPath()
          ctx.moveTo(x, y - 6)
          ctx.lineTo(x + 5.5, y + 4.5)
          ctx.lineTo(x - 5.5, y + 4.5)
          ctx.closePath()
          ctx.fill()
          ctx.strokeStyle = '#FFFFFF'
          ctx.lineWidth = 1.3
          ctx.stroke()
        }
      }

      if (hoverCell) {
        const [hr, hc] = hoverCell
        ctx.strokeStyle = 'rgba(16, 43, 36, 0.75)'
        ctx.lineWidth = 1.6
        ctx.strokeRect(hc * cellPx, hr * cellPx, cellPx, cellPx)
      }

      if (selectedCell) {
        const [sr, sc] = selectedCell
        ctx.strokeStyle = mode === 'ignite' ? '#DC2626' : '#1F6B4E'
        ctx.lineWidth = 2.4
        ctx.strokeRect(sc * cellPx - 0.5, sr * cellPx - 0.5, cellPx + 1, cellPx + 1)
      }
    }
  }, [arrivalMap, assets, fireStates, forecastHorizonMin, hoverCell, landscape, layer, mode, selectedCell, units, waterSources, windDirDeg, windSpeedKmh])

  useEffect(() => {
    renderGrid()
  }, [renderGrid])

  const clientToCell = (clientX: number, clientY: number): [number, number] | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const rx = (clientX - rect.left) / rect.width
    const ry = (clientY - rect.top) / rect.height
    const col = Math.floor(rx * GRID_SIZE)
    const row = Math.floor(ry * GRID_SIZE)
    if (row < 0 || row >= GRID_SIZE || col < 0 || col >= GRID_SIZE) return null
    return [row, col]
  }

  const handleMouseDown = (e: React.MouseEvent) => {
    setDragging(true)
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    }
  }

  const handleMouseMove = (e: React.MouseEvent) => {
    const c = clientToCell(e.clientX, e.clientY)
    setHoverCell(c)
    if (!dragging) return
    const dx = e.clientX - dragRef.current.startX
    const dy = e.clientY - dragRef.current.startY
    if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true
    setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy })
  }

  const handleMouseUp = (e: React.MouseEvent) => {
    setDragging(false)
    if (!dragRef.current.moved && onSelectCell) {
      const c = clientToCell(e.clientX, e.clientY)
      if (c) onSelectCell(c[0], c[1])
    }
  }

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    const factor = e.deltaY < 0 ? 1.15 : 0.87
    setZoom((z) => Math.max(1, Math.min(4.5, Number((z * factor).toFixed(2)))))
  }

  const hoverInfo = hoverCell ? landscape[hoverCell[0] * GRID_SIZE + hoverCell[1]] : null

  return (
    <div className="flex flex-col gap-2.5">
      <div
        ref={containerRef}
        className="relative overflow-hidden rounded-xl border border-[#DCE3DF] bg-[#E8EFEA] select-none flex items-center justify-center"
        style={{ height }}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          setDragging(false)
          setHoverCell(null)
        }}
      >
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: dragging ? 'none' : 'transform 0.12s ease-out',
          }}
          className="h-full aspect-square flex items-center justify-center"
        >
          <canvas
            ref={canvasRef}
            width={basePx}
            height={basePx}
            className={`h-full w-full ${mode === 'ignite' ? 'cursor-crosshair' : dragging ? 'cursor-grabbing' : 'cursor-pointer'}`}
            style={{ imageRendering: 'pixelated' }}
          />
        </div>

        {/* Zoom Controls */}
        <div className="absolute right-2.5 top-2.5 flex flex-col gap-1 z-10">
          <button
            onClick={(e) => {
              e.stopPropagation()
              setZoom((z) => Math.min(4.5, Number((z + 0.4).toFixed(2))))
            }}
            className="rounded-lg border border-[#D4DCD7] bg-white/95 p-1.5 text-[#1D322A] shadow-sm hover:bg-[#F3F6F4]"
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              setZoom((z) => Math.max(1, Number((z - 0.4).toFixed(2))))
            }}
            className="rounded-lg border border-[#D4DCD7] bg-white/95 p-1.5 text-[#1D322A] shadow-sm hover:bg-[#F3F6F4]"
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              setZoom(1)
              setPan({ x: 0, y: 0 })
            }}
            className="rounded-lg border border-[#D4DCD7] bg-white/95 p-1.5 text-[#1D322A] shadow-sm hover:bg-[#F3F6F4]"
            title="Reset view"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Top-left coordinate badge */}
        <div className="absolute left-2.5 top-2.5 rounded-full border border-[#D4DCD7] bg-white/95 px-3 py-1 text-[10px] font-mono font-medium text-[#2A4239] shadow-sm pointer-events-none">
          64×64 GRID · 100 m/cell · {zoom.toFixed(1)}×
          {mode === 'ignite' && <span className="ml-2 text-[#DC2626] font-bold">CLICK TO SET IGNITION</span>}
        </div>

        {/* Hover readout */}
        {hoverInfo && (
          <div className="absolute left-2.5 bottom-2.5 rounded-lg border border-[#D4DCD7] bg-white/95 px-3 py-1.5 text-[10px] font-mono text-[#182B24] shadow-sm pointer-events-none">
            R{hoverInfo.row}:C{hoverInfo.col} · {hoverInfo.elevationM} m · Slope {hoverInfo.slopeDeg}° ·{' '}
            {FUEL_META[hoverInfo.fuelType].label} · Moist {Math.round(hoverInfo.moisture * 100)}%
            {arrivalMap && arrivalMap[hoverInfo.row * GRID_SIZE + hoverInfo.col] >= 0 && (
              <span className="ml-2 text-[#EA580C] font-bold">
                ETA +{arrivalMap[hoverInfo.row * GRID_SIZE + hoverInfo.col]}m
              </span>
            )}
          </div>
        )}
      </div>

      {showLegend && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4E9E5] bg-[#FAFBF9] px-3.5 py-2 text-[10px] text-[#5B6B64]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#DC2626]" /> Active Fire
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#EA580C]" /> Predicted (+10–20m)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#F59E0B]" /> Predicted (+30–60m)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#7C3E35]" /> Recently Burned
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#1F6B4E]" /> Contained / Unit
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#2563EB]" /> Water Source
            </span>
          </div>
          <span className="font-mono text-[#7A8781]">SIMULATED · Nilgiris Demo</span>
        </div>
      )}
    </div>
  )
}
