import React, { useState } from 'react'
import { AlertTriangle, Clock, Navigation, ShieldAlert, Truck } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { TacticalMap } from '../components/map/TacticalMap'
import {
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function BlazeNav() {
  const {
    incidents,
    selectedIncident,
    simState,
    forecast,
    units,
    waterSources,
    assets,
    routes,
    settings,
    isOffline,
  } = useFireline()

  const [selectedRouteId, setSelectedRouteId] = useState(routes[0]?.id ?? '')
  const activeRoute = routes.find((r) => r.id === selectedRouteId) ?? routes[0]

  const closedCount = routes.filter((r) => r.feasibility === 'CLOSED').length
  const constrainedCount = routes.filter((r) => r.feasibility === 'CONSTRAINED').length

  const statusStyle = (f: string) => {
    switch (f) {
      case 'CLOSED':
        return 'bg-[#FEECEC] text-[#B91C1C] border-[#F6C8C8]'
      case 'CONSTRAINED':
        return 'bg-[#FEF3E6] text-[#B45309] border-[#F6D7AE]'
      case 'REVIEW_REQUIRED':
        return 'bg-[#EBF3FD] text-[#1D4ED8] border-[#CFE0FA]'
      default:
        return 'bg-[#E6F4EE] text-[#166534] border-[#C6E6D6]'
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="OPERATIONS / ROUTE INTELLIGENCE"
        title="BlazeNav"
        subtitle="Resource staging corridors, road closures, travel estimates & mandatory human safety verification."
        badge={<DataStatusBadge status="SIMULATED" />}
      />

      <DataHonestyBanner
        compact
        text="SAFETY NOTICE — Shortest distance does NOT imply operational safety. All routes shown require access, visibility and smoke verification by authorised personnel."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
        <MetricCard label="Tracked routes" value={routes.length} sublabel="Simulated corridor graph" icon={<Navigation className="h-5 w-5" />} accent="cyan" />
        <MetricCard label="Road closures" value={closedCount} sublabel="RULE-SAFE-01 blocked" icon={<ShieldAlert className="h-5 w-5" />} accent="red" />
        <MetricCard label="Constrained" value={constrainedCount} sublabel="Steep / smoke advisory" icon={<AlertTriangle className="h-5 w-5" />} accent="orange" />
        <MetricCard label="Fleet units" value={units.length} sublabel="Last-known demo positions" icon={<Truck className="h-5 w-5" />} accent="emerald" />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel title="Tactical Routing Map" subtitle="Red dashed = CLOSED · Amber dashed = CONSTRAINED · Blue = Review/Advisory" className="xl:col-span-7" noPadding>
          <div className="p-3">
            <TacticalMap
              incidents={incidents}
              selectedIncidentId={selectedIncident.id}
              fireStates={simState.states}
              arrivalMap={forecast.arrivalMap}
              units={units}
              waterSources={waterSources}
              assets={assets}
              routes={routes}
              onlineBasemapEnabled={settings.onlineBasemapEnabled && !isOffline}
              height={460}
            />
          </div>
        </Panel>

        <Panel title="Proposed Routes & Constraints" subtitle="Select a corridor to review safety flags" className="xl:col-span-5">
          <div className="space-y-2.5">
            {routes.map((r) => {
              const isSel = r.id === activeRoute?.id
              const unit = units.find((u) => u.id === r.unitId)
              return (
                <button
                  key={r.id}
                  onClick={() => setSelectedRouteId(r.id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    isSel ? 'border-[#1F6B4E] bg-[#F4F9F6]' : 'border-[#E6ECE8] bg-white hover:bg-[#F8FAF8]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[13px] font-semibold text-[#12201B]">{r.name}</div>
                      <div className="text-[11px] text-[#66736D]">
                        {unit?.name ?? r.unitId} → {r.targetLabel}
                      </div>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${statusStyle(r.feasibility)}`}>
                      {r.feasibility.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-4 font-mono text-[11px] text-[#45564F]">
                    <span>{r.distanceKm} km</span>
                    <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> ~{r.estTimeMin} min</span>
                    <span className="text-[10px] text-[#7A8781]">Checked {new Date(r.lastChecked).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })} UTC</span>
                  </div>
                  {r.closureReason && (
                    <div className="mt-2 rounded-lg border border-[#F6C8C8] bg-[#FEECEC] px-2.5 py-1.5 text-[11px] text-[#991B1B]">
                      {r.closureReason}
                    </div>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {r.safetyFlags.map((f) => (
                      <span key={f} className="rounded-md bg-[#F2F5F3] border border-[#E2E8E4] px-2 py-0.5 text-[10px] text-[#35463F]">
                        {f}
                      </span>
                    ))}
                  </div>
                </button>
              )
            })}
          </div>
        </Panel>
      </div>

      <Panel title="Last-Known Response Unit Positions (Simulated)" subtitle="Do not rely on simulated coordinates for live dispatch">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                <th className="py-2.5 pr-3">Unit ID</th>
                <th className="py-2.5 px-3">Name</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Personnel</th>
                <th className="py-2.5 px-3">Water</th>
                <th className="py-2.5 px-3">Base Station</th>
                <th className="py-2.5 pl-3">Grid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EF]">
              {units.map((u) => (
                <tr key={u.id} className="hover:bg-[#F8FAF8]">
                  <td className="py-2.5 pr-3 font-mono font-bold text-[#1F6B4E]">{u.id}</td>
                  <td className="py-2.5 px-3 font-semibold text-[#14231D]">{u.name}</td>
                  <td className="py-2.5 px-3 font-mono text-[10px] text-[#66736D]">{u.type}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        u.status === 'DEPLOYED'
                          ? 'bg-[#FEF3E6] text-[#B45309]'
                          : u.status === 'EN_ROUTE'
                            ? 'bg-[#EBF3FD] text-[#1D4ED8]'
                            : u.status === 'MAINTENANCE'
                              ? 'bg-[#EEF2F0] text-[#5E6D66]'
                              : 'bg-[#E6F4EE] text-[#166534]'
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-mono">{u.personnelCount}</td>
                  <td className="py-2.5 px-3 font-mono text-[#2563EB]">
                    {u.waterCapacityL > 0 ? `${u.waterRemainingL} / ${u.waterCapacityL} L` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-[#5F6E67]">{u.baseStation}</td>
                  <td className="py-2.5 pl-3 font-mono text-[#6B7972]">({u.gridRow},{u.gridCol})</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  )
}
