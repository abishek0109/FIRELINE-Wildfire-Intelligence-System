import React, { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Activity, Flame, Leaf, ShieldAlert, Trees } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { GridCanvas64 } from '../components/map/GridCanvas64'
import { FUEL_META, GRID_SIZE } from '../engine/landscape'
import { FuelType } from '../types/fireline'
import {
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function Afterburn() {
  const { landscape, simState, assets, units, waterSources, selectedCell, setSelectedCell } = useFireline()
  const latest = simState.history[simState.history.length - 1]

  const vegBreakdown = useMemo(() => {
    const counts: Partial<Record<FuelType, number>> = {}
    for (let i = 0; i < landscape.length; i++) {
      const st = simState.states[i]
      if (st === 1 || st === 2) {
        const ft = landscape[i].fuelType
        counts[ft] = (counts[ft] ?? 0) + 1
      }
    }
    return Object.entries(counts)
      .map(([k, v]) => ({
        fuel: FUEL_META[k as FuelType].label,
        areaHa: v,
        color: FUEL_META[k as FuelType].color,
      }))
      .sort((a, b) => (b.areaHa ?? 0) - (a.areaHa ?? 0))
  }, [landscape, simState.states])

  const impactedAssets = useMemo(() => {
    return assets.filter((a) => {
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const r = a.gridRow + dr
          const c = a.gridCol + dc
          if (r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE) {
            const st = simState.states[r * GRID_SIZE + c]
            if (st === 1 || st === 2) return true
          }
        }
      }
      return false
    })
  }, [assets, simState.states])

  const restorations = [
    { zone: 'Steep Ridge Erosion Contour', priority: 'HIGH', action: 'Check-bund stabilization & native grass reseeding prior to monsoon.' },
    { zone: 'Shola Sanctuary Edge Buffer', priority: 'HIGH', action: 'Clear dead eucalyptus litter and monitor invasive weed regrowth.' },
    { zone: 'Access Track Drainage Culverts', priority: 'MEDIUM', action: 'Inspect slope runoff channels and smoke-damaged guardrails.' },
    { zone: 'Utility Repeater Access Spur', priority: 'MEDIUM', action: 'Verify cable insulation & vegetation clearance radius (15 m).' },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="OPERATIONS / POST-FIRE ANALYSIS"
        title="Afterburn"
        subtitle="Burn scar footprint, vegetation impact breakdown, damaged infrastructure notes & restoration priorities."
        badge={<DataStatusBadge status="SIMULATED" />}
      />

      <DataHonestyBanner compact text="SIMULATED POST-FIRE ANALYSIS — Calculated from current 64×64 simulation scar and sample restoration records. Not live field survey imagery." />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
        <MetricCard label="Burned area" value={`${latest.burnedAreaHa} ha`} sublabel={`${latest.activeCells + latest.burnedCells} impacted cells`} icon={<Flame className="h-5 w-5" />} accent="orange" />
        <MetricCard label="Fire perimeter" value={`${latest.perimeterKm} km`} sublabel="Current scar edge length" icon={<Activity className="h-5 w-5" />} accent="cyan" />
        <MetricCard label="Fuel types hit" value={vegBreakdown.length} sublabel="Vegetation strata logged" icon={<Trees className="h-5 w-5" />} accent="emerald" />
        <MetricCard label="Assets in buffer" value={impactedAssets.length} sublabel="Within 200 m of scar" icon={<ShieldAlert className="h-5 w-5" />} accent={impactedAssets.length > 0 ? 'red' : 'emerald'} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel title="Simulated Burn Perimeter & Scar" subtitle="Reflects live state of the Fire Simulation engine" className="xl:col-span-6">
          <GridCanvas64
            landscape={landscape}
            layer="perimeter"
            fireStates={simState.states}
            selectedCell={selectedCell}
            onSelectCell={(r, c) => setSelectedCell([r, c])}
            units={units}
            waterSources={waterSources}
            assets={assets}
            height={380}
          />
        </Panel>

        <Panel title="Affected Vegetation Breakdown (ha)" subtitle="Distribution of burned/active cells by fuel class" className="xl:col-span-6">
          {vegBreakdown.length === 0 ? (
            <div className="py-16 text-center text-xs text-[#66736D]">No burned cells yet in the current simulation state.</div>
          ) : (
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={vegBreakdown} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid stroke="#E6ECE8" strokeDasharray="3 3" />
                  <XAxis type="number" tick={{ fill: '#5F6E67', fontSize: 11 }} unit=" ha" />
                  <YAxis type="category" dataKey="fuel" width={140} tick={{ fill: '#1F2F2A', fontSize: 11 }} />
                  <Tooltip contentStyle={{ background: '#FFFFFF', border: '1px solid #D4DCD7', borderRadius: 8, fontSize: 12, color: '#14231D' }} />
                  <Bar dataKey="areaHa" name="Affected Area (ha)" radius={[0, 5, 5, 0]} isAnimationActive={false}>
                    {vegBreakdown.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Infrastructure & Damage Observations" subtitle="Buffer intersection check (200 m radius)">
          {impactedAssets.length === 0 ? (
            <div className="rounded-xl border border-[#C6E6D6] bg-[#E6F4EE] p-3.5 text-xs font-medium text-[#166534]">
              No configured settlements or infrastructure currently lie inside the 200 m buffer of active/burned simulation cells.
            </div>
          ) : (
            <div className="space-y-2.5">
              {impactedAssets.map((a) => (
                <div key={a.id} className="rounded-xl border border-[#F6C8C8] bg-[#FFF7F7] p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#12201B]">{a.name}</span>
                    <span className="font-mono text-[10px] font-bold text-[#B91C1C]">{a.category}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#5F6E67]">Requires field inspection to verify actual damage. Simulation cannot confirm physical impact.</p>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Ecological Restoration Priorities (Sample)" subtitle="Recommended post-containment verification checklist">
          <div className="space-y-2.5">
            {restorations.map((r) => (
              <div key={r.zone} className="rounded-xl border border-[#E6ECE8] bg-[#FAFBF9] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#12201B]">
                    <Leaf className="h-3.5 w-3.5 text-[#1F6B4E]" /> {r.zone}
                  </span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${r.priority === 'HIGH' ? 'bg-[#FEF3E6] text-[#B45309]' : 'bg-[#EBF3FD] text-[#1D4ED8]'}`}>
                    {r.priority}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#5F6E67]">{r.action}</p>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  )
}
