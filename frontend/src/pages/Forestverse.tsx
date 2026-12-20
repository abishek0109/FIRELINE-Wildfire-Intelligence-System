import React, { useState } from 'react'
import { Layers, Info, Compass, Droplets, Flame, Wind, Mountain } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { GridCanvas64 } from '../components/map/GridCanvas64'
import { ForestLayer } from '../types/fireline'
import { FUEL_META, GRID_SIZE } from '../engine/landscape'
import { fireStateLabel } from '../engine/simulator'
import {
  DataHonestyBanner,
  DataStatusBadge,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

const LAYERS: Array<{ id: ForestLayer; label: string; desc: string }> = [
  { id: 'terrain', label: 'Terrain', desc: 'Shaded fuel & elevation relief' },
  { id: 'elevation', label: 'Elevation', desc: '1,750 m – 2,570 m contours' },
  { id: 'slope', label: 'Slope', desc: 'Steepness gradient (degrees)' },
  { id: 'vegetation', label: 'Vegetation Density', desc: 'Canopy cover ratio 0–1' },
  { id: 'fuel', label: 'Fuel Type', desc: 'Shola, Eucalyptus, Pine, Grass' },
  { id: 'moisture', label: 'Moisture', desc: 'Estimated fuel moisture' },
  { id: 'wind', label: 'Wind', desc: 'Exposure & direction vectors' },
  { id: 'weather', label: 'Weather', desc: 'Surface temperature profile' },
  { id: 'ignition', label: 'Ignition Risk', desc: 'Composite demo risk index' },
  { id: 'perimeter', label: 'Fire Perimeter', desc: 'Active & recently burned cells' },
  { id: 'predicted', label: 'Predicted Spread', desc: '+60 min arrival envelope' },
  { id: 'resources', label: 'Response Resources', desc: 'Units, water & protected zones' },
]

export function Forestverse() {
  const {
    landscape,
    simState,
    simConfig,
    forecast,
    selectedCell,
    setSelectedCell,
    units,
    waterSources,
    assets,
  } = useFireline()

  const [layer, setLayer] = useState<ForestLayer>('terrain')

  const idx = selectedCell[0] * GRID_SIZE + selectedCell[1]
  const cell = landscape[idx]
  const fireState = simState.states[idx] as 0 | 1 | 2 | 3
  const arrivalMin = forecast.arrivalMap[idx]
  const fuel = FUEL_META[cell.fuelType]

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="INTELLIGENCE / DIGITAL TWIN"
        title="Forestverse"
        subtitle="Interactive 64 × 64 cell landscape (4,096 cells · 100 m × 100 m per cell · 10-minute interval)."
        badge={<DataStatusBadge status="SIMULATED" />}
      />

      <DataHonestyBanner
        compact
        text="GENERATED DEMONSTRATION LANDSCAPE — Synthetic Nilgiris/Ooty-inspired topography and fuel layers. Never represented as live satellite observations."
      />

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E4E9E5] bg-white p-2.5 shadow-card">
        {LAYERS.map((l) => (
          <button
            key={l.id}
            onClick={() => setLayer(l.id)}
            title={l.desc}
            className={`rounded-lg border px-3 py-1.5 text-[12px] font-medium transition-colors ${
              layer === l.id
                ? 'border-[#1F6B4E] bg-[#1F6B4E] text-white'
                : 'border-[#E2E8E4] bg-[#F8FAF8] text-[#3B4E46] hover:bg-[#EDF2EE] hover:text-[#12201B]'
            }`}
          >
            {l.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title={`Layer: ${LAYERS.find((l) => l.id === layer)?.label}`}
          subtitle={`${LAYERS.find((l) => l.id === layer)?.desc} · Scroll to zoom, drag to pan, click cell to inspect`}
          className="xl:col-span-8"
        >
          <GridCanvas64
            landscape={landscape}
            layer={layer}
            fireStates={simState.states}
            arrivalMap={forecast.arrivalMap}
            selectedCell={selectedCell}
            onSelectCell={(r, c) => setSelectedCell([r, c])}
            units={units}
            waterSources={waterSources}
            assets={assets}
            windDirDeg={simConfig.windDirDeg}
            windSpeedKmh={simConfig.windSpeedKmh}
            height={520}
          />
        </Panel>

        <Panel
          title="Selected Grid Cell"
          subtitle={`R${cell.row}:C${cell.col} · #${idx + 1}/4,096`}
          className="xl:col-span-4"
          badge={<DataStatusBadge status={cell.dataSource} />}
        >
          <div className="space-y-3.5 text-xs">
            <div className="rounded-xl border border-[#E6ECE8] bg-[#F8FAF8] p-3.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Coordinates (Synthetic)</div>
                <div className="mt-0.5 font-mono text-xs font-semibold text-[#12201B]">
                  {cell.lat.toFixed(5)}° N, {cell.lon.toFixed(5)}° E
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                  fireState === 1
                    ? 'bg-[#FEECEC] text-[#B91C1C]'
                    : fireState === 2
                      ? 'bg-[#F3E8E6] text-[#7C3E35]'
                      : fireState === 3
                        ? 'bg-[#E6F4EE] text-[#166534]'
                        : 'bg-[#EEF2F0] text-[#4B5E56]'
                }`}
              >
                {fireStateLabel(fireState)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-[#E6ECE8] bg-white p-3">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-[#6B7972]">
                  <Mountain className="h-3 w-3 text-[#1F6B4E]" /> Elevation
                </div>
                <div className="mt-1 font-mono text-base font-bold text-[#12201B]">{cell.elevationM} m</div>
                <div className="text-[10px] text-[#66736D]">Slope {cell.slopeDeg}° · Aspect {cell.aspectDeg}°</div>
              </div>

              <div className="rounded-lg border border-[#E6ECE8] bg-white p-3">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-[#6B7972]">
                  <Flame className="h-3 w-3 text-[#DC2626]" /> Risk Score
                </div>
                <div
                  className={`mt-1 font-mono text-base font-bold ${
                    cell.ignitionRisk >= 0.72
                      ? 'text-[#DC2626]'
                      : cell.ignitionRisk >= 0.45
                        ? 'text-[#C27803]'
                        : 'text-[#1F6B4E]'
                  }`}
                >
                  {Math.round(cell.ignitionRisk * 100)} / 100
                </div>
                <div className="text-[10px] text-[#66736D]">Composite demo index</div>
              </div>

              <div className="rounded-lg border border-[#E6ECE8] bg-white p-3">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-[#6B7972]">
                  <Droplets className="h-3 w-3 text-[#2563EB]" /> Moisture
                </div>
                <div className="mt-1 font-mono text-base font-bold text-[#2563EB]">
                  {Math.round(cell.moisture * 100)}%
                </div>
                <div className="text-[10px] text-[#66736D]">RH {cell.humidityPct}% · {cell.tempC}°C</div>
              </div>

              <div className="rounded-lg border border-[#E6ECE8] bg-white p-3">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-[#6B7972]">
                  <Wind className="h-3 w-3 text-[#2563EB]" /> Wind Exp.
                </div>
                <div className="mt-1 font-mono text-base font-bold text-[#12201B]">
                  {Math.round(cell.windExposure * 100)}%
                </div>
                <div className="text-[10px] text-[#66736D]">Base {simConfig.windSpeedKmh} km/h</div>
              </div>
            </div>

            <div className="rounded-xl border border-[#E6ECE8] bg-[#F8FAF8] p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972] inline-flex items-center gap-1">
                  <Layers className="h-3 w-3 text-[#1F6B4E]" /> Vegetation & Fuel Type
                </span>
                <span className="h-3 w-3 rounded border border-black/15" style={{ backgroundColor: fuel.color }} />
              </div>
              <div className="text-sm font-bold text-[#12201B]">{fuel.label}</div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-[#45564F] font-mono">
                <div>Veg Density: {Math.round(cell.vegetationDensity * 100)}%</div>
                <div>Fuel Load: {Math.round(cell.fuelLoad * 100)}%</div>
                <div>Base Flamm.: {Math.round(fuel.baseFlammability * 100)}%</div>
                <div>Burn Steps: {fuel.burnDurationSteps}</div>
              </div>
            </div>

            <div className="rounded-xl border border-[#E6ECE8] bg-white p-3.5 space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972] inline-flex items-center gap-1">
                <Compass className="h-3 w-3 text-[#1F6B4E]" /> Spatial Flags & Forecast
              </div>
              <div className="flex flex-wrap gap-1.5">
                {cell.isRoad && <span className="rounded-full bg-[#EBF3FD] px-2.5 py-0.5 text-[10px] font-medium text-[#1D4ED8]">Road Firebreak</span>}
                {cell.isWater && <span className="rounded-full bg-[#EBF3FD] px-2.5 py-0.5 text-[10px] font-medium text-[#1D4ED8]">Water Body</span>}
                {cell.isSettlement && <span className="rounded-full bg-[#FEF3E6] px-2.5 py-0.5 text-[10px] font-medium text-[#B45309]">Settlement Zone</span>}
                {cell.isProtectedZone && <span className="rounded-full bg-[#E6F4EE] px-2.5 py-0.5 text-[10px] font-medium text-[#166534]">Shola Protected</span>}
                {!cell.isRoad && !cell.isWater && !cell.isSettlement && !cell.isProtectedZone && (
                  <span className="text-[11px] text-[#66736D]">Open wildland cell</span>
                )}
              </div>
              <div className="pt-1 font-mono text-[11px] text-[#35463F]">
                Predicted arrival:{' '}
                <span className={arrivalMin >= 0 ? 'text-[#C2410C] font-bold' : 'text-[#6B7972]'}>
                  {arrivalMin === 0 ? 'Active / Burned now' : arrivalMin > 0 ? `+${arrivalMin} min (demo)` : 'Not reached within +60 min'}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-[#E6ECE8] bg-[#FAFBF9] p-3 text-[11px] text-[#5F6E67]">
              <Info className="h-3.5 w-3.5 shrink-0 text-[#2563EB] mt-0.5" />
              <span>Provenance: <strong className="text-[#12201B]">{cell.dataSource}</strong> · {cell.freshnessLabel}</span>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  )
}
