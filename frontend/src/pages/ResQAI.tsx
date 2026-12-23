import React, { useEffect, useState } from 'react'
import { Droplets, RefreshCw, Route, Truck } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { fetchResourceAllocation } from '../services/api'
import processedResources from '../data/processedResources.json'
import {
  ActionButton,
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function ResQAI() {
  const { settings, isOffline, selectedIncident } = useFireline()
  const [alloc, setAlloc] = useState<any>(null)
  const [loading, setLoading] = useState(false)

  const units = (processedResources as any).units as any[]

  const runOptimiser = async () => {
    setLoading(true)
    const r = selectedIncident.gridRow
    const c = selectedIncident.gridCol
    const targets = [
      [Math.min(63, r + 1), Math.min(63, c + 2)],
      [Math.min(63, r + 2), Math.min(63, c + 1)],
      [r, Math.min(63, c + 2)],
      [Math.min(63, r + 2), c],
      [Math.max(0, r - 1), Math.min(63, c + 2)],
      [Math.min(63, r + 2), Math.max(0, c - 1)],
    ]
    const data = await fetchResourceAllocation(settings.apiBaseUrl, targets)
    setAlloc(data)
    setLoading(false)
  }

  useEffect(() => {
    if (!isOffline) runOptimiser()
  }, [isOffline, selectedIncident.id])

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="FIRESHIELD / RESOURCE DEMAND & OPTIMISATION"
        title="ResQ AI"
        subtitle="Official resources.csv units (U1–U6) assigned via SciPy Hungarian algorithm & terrain-weighted Dijkstra routing."
        badge={<DataStatusBadge status="CACHED" />}
        actions={
          <ActionButton variant="primary" onClick={runOptimiser} disabled={loading || isOffline}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Run Optimiser (A6)
          </ActionButton>
        }
      />

      <DataHonestyBanner
        compact
        text="REAL OPTIMISATION SOLVER — Zero hardcoded travel distances or allocations. Assignments respect start cell, speed (m/min), capacity (cells), cooldown (min), rock barriers, and 20% water reserve floor. Water estimate = 1.8 kL/suppressed cell (planning assumption)."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Benchmark units" value={units.length} sublabel="core_reference/resources.csv" icon={<Truck className="h-5 w-5" />} accent="emerald" />
        <MetricCard label="Units assigned" value={alloc ? alloc.unitsAssigned : '—'} sublabel="Zero double-booking" icon={<Truck className="h-5 w-5" />} accent="cyan" />
        <MetricCard label="Total travel dist." value={alloc ? `${alloc.totalTravelDistanceKm} km` : '—'} sublabel="Terrain-weighted Dijkstra" icon={<Route className="h-5 w-5" />} accent="orange" />
        <MetricCard label="Est. water demand" value={alloc ? `${alloc.estimatedWaterKL} kL` : '—'} sublabel={alloc ? `Reserve OK: ${alloc.waterReserveOk ? 'YES' : 'NO'}` : 'Run optimiser'} icon={<Droplets className="h-5 w-5" />} accent={alloc?.waterReserveOk === false ? 'red' : 'emerald'} />
      </div>

      <Panel title="Official Unit Constraints (core_reference/resources.csv)" subtitle="Available offline directly from processed benchmark asset">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                <th className="py-2 pr-3">Unit ID</th>
                <th className="py-2 px-3">Start Cell</th>
                <th className="py-2 px-3">Speed</th>
                <th className="py-2 px-3">Capacity</th>
                <th className="py-2 pl-3">Cooldown</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EF] font-mono text-[11px]">
              {units.map((u) => (
                <tr key={u.unitId} className="hover:bg-[#F8FAF8]">
                  <td className="py-2.5 pr-3 font-bold text-[#1F6B4E]">{u.unitId}</td>
                  <td className="py-2.5 px-3">{u.startCell} ({u.startRow},{u.startCol})</td>
                  <td className="py-2.5 px-3">{u.speedMPerMin} m/min</td>
                  <td className="py-2.5 px-3">{u.capacityCells} cells</td>
                  <td className="py-2.5 pl-3">{u.cooldownMin} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {alloc?.assignments?.length > 0 && (
        <Panel title="Computed Optimal Assignments (Hungarian + Dijkstra)" subtitle={alloc.method}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                  <th className="py-2 pr-3">Unit</th>
                  <th className="py-2 px-3">Target</th>
                  <th className="py-2 px-3">Distance</th>
                  <th className="py-2 px-3">ETA / Step</th>
                  <th className="py-2 pl-3">Rationale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2EF] text-[11px]">
                {alloc.assignments.map((a: any) => (
                  <tr key={a.unitId} className="hover:bg-[#F8FAF8]">
                    <td className="py-2.5 pr-3 font-mono font-bold text-[#1F6B4E]">{a.unitId}</td>
                    <td className="py-2.5 px-3 font-mono">{a.targetCell}</td>
                    <td className="py-2.5 px-3 font-mono">{a.distanceKm} km</td>
                    <td className="py-2.5 px-3 font-mono">{a.etaMin} min (S+{a.arrivalStep})</td>
                    <td className="py-2.5 pl-3 text-[#45564F]">{a.rationale}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  )
}
