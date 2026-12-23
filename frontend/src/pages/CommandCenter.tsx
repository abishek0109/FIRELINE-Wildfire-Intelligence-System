import React, { useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  Bot,
  Clock,
  Database,
  Flame,
  HeartPulse,
  HelpCircle,
  MapPin,
  Play,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Users,
  Wind,
  X,
} from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { useHybrid } from '../store/HybridContext'
import { cellToLatLon } from '../engine/landscape'
import { Incident } from '../types/fireline'
import { TacticalMap } from '../components/map/TacticalMap'
import {
  ActionButton,
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
  RiskBadge,
  SyncStateBadge,
} from '../components/ui/Primitives'
import { compassDirectionLabel } from '../engine/simulator'

export function CommandCenter() {
  const {
    incidents,
    selectedIncident,
    setSelectedIncidentId,
    units,
    waterSources,
    assets,
    routes,
    alerts,
    agents,
    events,
    simState,
    simConfig,
    forecast,
    activePlan,
    settings,
    isOffline,
    setActivePage,
    runAgentsNow,
    acknowledgeAlert,
  } = useFireline()

  const [helpOpen, setHelpOpen] = useState(false)
  const { fieldIncidents, networkMode, pendingCount, failedCount } = useHybrid()

  useEffect(() => {
    if (!helpOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHelpOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [helpOpen])

  // Merge live/offline field-reported incidents onto the control-room map
  const combinedIncidents: Incident[] = React.useMemo(() => {
    const mapped: Incident[] = fieldIncidents.map((fi) => {
      const [gridLat, gridLon] = cellToLatLon(fi.gridRow, fi.gridCol)
      const lat = fi.lat ?? gridLat
      const lon = fi.lon ?? gridLon
      return {
        id: fi.id,
        name: fi.name,
        sector: fi.sector,
        locationLabel:
          fi.gpsSource === 'DEVICE_GPS' && fi.lat !== null
            ? `${fi.lat.toFixed(4)}° N, ${fi.lon?.toFixed(4)}° E (Device GPS)`
            : `Grid (${fi.gridRow},${fi.gridCol}) · ${fi.gpsSource}`,
        lat,
        lon,
        gridRow: fi.gridRow,
        gridCol: fi.gridCol,
        status: fi.status,
        riskLevel: fi.riskLevel,
        detectionSource: `${fi.detectionSource} (${fi.syncStatus})`,
        lastObservation: fi.updatedAt,
        confidencePct: fi.aiRiskScore !== null && fi.aiRiskScore !== undefined ? Math.round(fi.aiRiskScore * 100) : 70,
        freshnessLabel: `FIELD · ${fi.syncStatus} (v${fi.version})`,
        dataStatus: fi.syncStatus === 'SYNCED' ? 'LIVE' : 'CACHED',
        activeAreaHa: fi.activeAreaHa,
        predictedAreaHa: Math.max(fi.activeAreaHa * 1.6, fi.activeAreaHa),
        perimeterKm: Number((Math.sqrt(Math.max(fi.activeAreaHa, 1)) * 0.4).toFixed(1)),
        windSpeedKmh: simConfig.windSpeedKmh,
        windDirDeg: simConfig.windDirDeg,
        humidityPct: simConfig.humidityPct,
        tempC: simConfig.tempC,
        fuelMoisturePct: simConfig.moisturePct,
        notes: fi.notes,
        isSimulated: false,
      }
    })
    return [...incidents, ...mapped]
  }, [fieldIncidents, incidents, simConfig])

  const activeIncidentsCount = combinedIncidents.filter((i) => i.status === 'ACTIVE' || i.status === 'CONTAINING').length
  const criticalCount = combinedIncidents.filter((i) => i.riskLevel === 'CRITICAL').length
  const highCount = combinedIncidents.filter((i) => i.riskLevel === 'HIGH').length
  const latestSim = simState.history[simState.history.length - 1]
  const projected60 = forecast.snapshots[forecast.snapshots.length - 1]?.burnedAreaHa ?? selectedIncident.predictedAreaHa
  const availableUnits = units.filter((u) => u.status === 'AVAILABLE' || u.status === 'STANDBY').length
  const deployedUnits = units.filter((u) => u.status === 'DEPLOYED' || u.status === 'EN_ROUTE').length

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="COMMAND / NILGIRIS DISTRICT"
        title="Overview"
        subtitle="A clear view of incidents, landscape conditions, and response readiness."
        actions={
          <>
            <ActionButton variant="secondary" onClick={() => setActivePage('hybrid-sync')}>
              <Activity className="h-3.5 w-3.5 text-[#1F6B4E]" />
              {networkMode} {pendingCount + failedCount > 0 ? `(${pendingCount + failedCount})` : ''}
            </ActionButton>
            <ActionButton variant="secondary" onClick={() => setHelpOpen(true)}>
              <HelpCircle className="h-3.5 w-3.5 text-[#5E6D66]" /> Help
            </ActionButton>
            <ActionButton variant="primary" onClick={() => setActivePage('fire-simulation')}>
              <Activity className="h-3.5 w-3.5" /> Live command
            </ActionButton>
          </>
        }
      />

      {/* Top KPI Cards — Clean left-side tinted icon squares matching reference */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Active incidents"
          value={String(activeIncidentsCount).padStart(2, '0')}
          sublabel={`${criticalCount} critical · ${highCount} high · SIMULATED`}
          icon={<Flame className="h-5 w-5" />}
          accent="red"
          onClick={() => setActivePage('forestverse')}
        />
        <MetricCard
          label="Area burned / forecast"
          value={`${latestSim.burnedAreaHa} ha`}
          sublabel={`Step ${latestSim.step} · +60m est. ${projected60.toFixed(1)} ha`}
          icon={<MapPin className="h-5 w-5" />}
          accent="emerald"
          onClick={() => setActivePage('flamecast')}
        />
        <MetricCard
          label="Resources available"
          value={`${availableUnits} / ${units.length}`}
          sublabel={`${deployedUnits} deployed · synthetic inventory`}
          icon={<Users className="h-5 w-5" />}
          accent="emerald"
          onClick={() => setActivePage('blazenav')}
        />
        <MetricCard
          label="Data reliability"
          value={isOffline ? 'SIMULATED' : 'LOCAL API'}
          sublabel={isOffline ? 'No live feeds connected' : 'Local FastAPI link active'}
          icon={<Database className="h-5 w-5" />}
          accent="orange"
          onClick={() => setActivePage('data-management')}
        />
      </div>

      {/* Main Map + Incident Overview Panel */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title="Nilgiris District · Tactical Wildfire Map"
          subtitle={`6.4 km × 6.4 km synthetic sector · Step ${latestSim.step} (+${latestSim.elapsedMin} min)`}
          badge={<DataStatusBadge status={selectedIncident.dataStatus} />}
          className="xl:col-span-8"
          noPadding
          action={
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-[#DCE3DF] bg-[#F6F8F6] px-2.5 py-0.5 text-[11px] font-medium text-[#355246]">
                <Wind className="h-3 w-3 text-[#1F6B4E]" /> {simConfig.windSpeedKmh} km/h {compassDirectionLabel(simConfig.windDirDeg)}
              </span>
              <ActionButton size="xs" variant="secondary" onClick={() => setActivePage('forestverse')}>
                64×64 Twin
              </ActionButton>
            </div>
          }
          footer="Source: Synthetic Nilgiris demonstration landscape (64×64 cells · 100 m × 100 m). Offline vector basemap is used by default; no live satellite detections are connected."
        >
          <div className="p-3">
            <TacticalMap
              incidents={combinedIncidents}
              selectedIncidentId={selectedIncident.id}
              onSelectIncident={setSelectedIncidentId}
              fireStates={simState.states}
              arrivalMap={forecast.arrivalMap}
              units={units}
              waterSources={waterSources}
              assets={assets}
              routes={routes}
              onlineBasemapEnabled={settings.onlineBasemapEnabled && !isOffline}
              height={430}
            />
          </div>
        </Panel>

        {/* Right Incident Overview */}
        <Panel
          title="Incident Overview"
          badge={<RiskBadge level={selectedIncident.riskLevel} />}
          className="xl:col-span-4"
        >
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[#E6ECE8] bg-[#F8FAF8] p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-bold text-[#1F6B4E]">{selectedIncident.id}</span>
                <span className="rounded-full bg-[#E6F4EE] px-2 py-0.5 text-[10px] font-semibold text-[#166534]">
                  {selectedIncident.status}
                </span>
              </div>
              <h4 className="mt-1.5 text-[15px] font-bold text-[#12201B]">{selectedIncident.name}</h4>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#5F6E67]">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1F6B4E]" /> {selectedIncident.locationLabel}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-[#E6ECE8] bg-white p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Detection</div>
                <div className="mt-1 text-[12px] font-medium text-[#182B24] leading-snug">
                  {selectedIncident.detectionSource}
                </div>
              </div>
              <div className="rounded-lg border border-[#E6ECE8] bg-white p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Last Obs.</div>
                <div className="mt-1 font-mono text-[12px] font-semibold text-[#182B24]">
                  {new Date(selectedIncident.lastObservation).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })}{' '}
                  UTC
                </div>
              </div>
              <div className="rounded-lg border border-[#E6ECE8] bg-white p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Confidence</div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="font-mono text-base font-bold text-[#2563EB]">{selectedIncident.confidencePct}%</span>
                  <span className="text-[10px] text-[#7A8781]">rule-based</span>
                </div>
              </div>
              <div className="rounded-lg border border-[#E6ECE8] bg-white p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Freshness</div>
                <div className="mt-1 text-[11px] font-semibold text-[#B45309] leading-snug">
                  {selectedIncident.freshnessLabel}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#E6ECE8] bg-[#F8FAF8] p-3.5">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                Environmental Inputs (Demo)
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-base font-bold text-[#12201B] tabular-nums">{simConfig.tempC}°C</div>
                  <div className="text-[10px] text-[#6B7972]">Temp</div>
                </div>
                <div>
                  <div className="text-base font-bold text-[#12201B] tabular-nums">{simConfig.humidityPct}%</div>
                  <div className="text-[10px] text-[#6B7972]">Humidity</div>
                </div>
                <div>
                  <div className="text-base font-bold text-[#12201B] tabular-nums">{simConfig.moisturePct}%</div>
                  <div className="text-[10px] text-[#6B7972]">Moisture</div>
                </div>
              </div>
            </div>

            {activePlan && (
              <div className="rounded-xl border border-[#D4E2DA] bg-[#F4F9F6] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1F6B4E]">
                    Plan v{activePlan.version}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                      activePlan.status === 'APPROVED'
                        ? 'bg-[#D6EDE2] text-[#166534]'
                        : activePlan.status === 'REJECTED'
                          ? 'bg-[#FEECEC] text-[#B91C1C]'
                          : 'bg-[#FEF3E6] text-[#B45309]'
                    }`}
                  >
                    {activePlan.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-[#3B4E46] line-clamp-2 leading-relaxed">{activePlan.summary}</p>
                <div className="mt-2.5 flex items-center gap-2">
                  <ActionButton size="xs" variant="primary" onClick={() => setActivePage('response-plans')}>
                    <ShieldCheck className="h-3 w-3" /> Approval Centre
                  </ActionButton>
                  <ActionButton size="xs" variant="secondary" onClick={runAgentsNow}>
                    <Bot className="h-3 w-3" /> Re-run Agents
                  </ActionButton>
                </div>
              </div>
            )}
          </div>
        </Panel>
      </div>

      {/* Bottom Summary Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <Panel
          title="Recent Alerts (AlertX)"
          subtitle="Simulated local notification stream"
          action={<ActionButton size="xs" variant="ghost" onClick={() => setActivePage('alertx')}>View all</ActionButton>}
        >
          <div className="divide-y divide-[#EDF0EC]">
            {alerts.slice(0, 4).map((a) => (
              <div key={a.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle
                      className={`h-3.5 w-3.5 shrink-0 ${
                        a.severity === 'CRITICAL'
                          ? 'text-[#DC2626]'
                          : a.severity === 'HIGH'
                            ? 'text-[#EA580C]'
                            : 'text-[#C27803]'
                      }`}
                    />
                    <span className="truncate text-[12px] font-semibold text-[#14231D]">{a.title}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-[#66736D]">{a.location}</p>
                </div>
                {!a.acknowledged ? (
                  <button
                    onClick={() => acknowledgeAlert(a.id)}
                    className="shrink-0 rounded-md border border-[#D4DCD7] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#1F2F2A] hover:bg-[#F2F5F3]"
                  >
                    Ack
                  </button>
                ) : (
                  <span className="shrink-0 text-[10px] font-semibold text-[#166534]">Ack’d</span>
                )}
              </div>
            ))}
          </div>
        </Panel>

        <Panel
          title="AI Agent Activity"
          subtitle="7 structured software agents"
          action={<ActionButton size="xs" variant="ghost" onClick={() => setActivePage('ai-agents')}>Inspect</ActionButton>}
        >
          <div className="divide-y divide-[#EDF0EC]">
            {agents.slice(0, 5).map((ag) => (
              <div key={ag.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-semibold text-[#14231D]">{ag.shortName}</div>
                  <div className="truncate text-[11px] text-[#66736D]">{ag.latestEvent}</div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    ag.status === 'Active' || ag.status === 'Completed'
                      ? 'bg-[#E6F4EE] text-[#166534]'
                      : ag.status === 'Degraded'
                        ? 'bg-[#FEF5E6] text-[#B45309]'
                        : 'bg-[#EEF2F0] text-[#5E6D66]'
                  }`}
                >
                  {ag.status}
                </span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel
          title="Simulation & System Log"
          subtitle="Deterministic local state"
          action={<ActionButton size="xs" variant="ghost" onClick={() => setActivePage('scenario-analysis')}>Compare</ActionButton>}
        >
          <div className="mb-3 grid grid-cols-3 gap-2 rounded-xl border border-[#E6ECE8] bg-[#F8FAF8] p-2.5 text-center">
            <div>
              <div className="text-sm font-bold text-[#DC2626] tabular-nums">{latestSim.activeCells}</div>
              <div className="text-[10px] text-[#6B7972]">Active</div>
            </div>
            <div>
              <div className="text-sm font-bold text-[#12201B] tabular-nums">{latestSim.burnedAreaHa} ha</div>
              <div className="text-[10px] text-[#6B7972]">Burned</div>
            </div>
            <div>
              <div className="text-sm font-bold text-[#1F6B4E] tabular-nums">{latestSim.perimeterKm} km</div>
              <div className="text-[10px] text-[#6B7972]">Perimeter</div>
            </div>
          </div>

          <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
            {events.slice(0, 4).map((e) => (
              <div key={e.id} className="rounded-lg border border-[#EAEFEA] bg-[#FAFBF9] px-3 py-2">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-mono text-[#6B7972] inline-flex items-center gap-1">
                    <Clock className="h-2.5 w-2.5" />
                    {e.module}
                  </span>
                  <SyncStateBadge state={e.syncState} />
                </div>
                <p className="mt-1 text-[11px] text-[#35463F] leading-snug">{e.message}</p>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Subtle Secondary Readiness Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <MetricCard
          label="High-risk assets"
          value={assets.filter((a) => a.exposureLevel === 'CRITICAL' || a.exposureLevel === 'HIGH').length}
          sublabel="Settlements & utilities in watch"
          icon={<ShieldAlert className="h-5 w-5" />}
          accent="red"
          onClick={() => setActivePage('priority-iq')}
        />
        <MetricCard
          label="Deployed units"
          value={deployedUnits}
          sublabel="Tracked via simulated positions"
          icon={<Truck className="h-5 w-5" />}
          accent="cyan"
          onClick={() => setActivePage('blazenav')}
        />
        <MetricCard
          label="System health"
          value={isOffline ? 'LOCAL READY' : 'NOMINAL'}
          sublabel="Offline simulation engine active"
          icon={<HeartPulse className="h-5 w-5" />}
          accent="emerald"
          onClick={() => setActivePage('system-settings')}
        />
      </div>

      <DataHonestyBanner compact />

      {/* Help Modal */}
      {helpOpen && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-[#0C211B]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setHelpOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#DCE3DF] bg-white p-6 shadow-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#1F6B4E]">
                  FIRELINE Guide
                </div>
                <h2 className="mt-0.5 text-lg font-bold text-[#12201B]">About this Command Platform</h2>
              </div>
              <button
                onClick={() => setHelpOpen(false)}
                className="rounded-lg p-1.5 text-[#66736D] hover:bg-[#F1F5F2] hover:text-[#12201B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5 text-[13px] leading-relaxed text-[#465750]">
              <p>
                <strong>FIRELINE</strong> is an offline-capable decision-support system for Ooty Hacks 2026. It simulates wildfire behaviour across a <strong>64 × 64 grid</strong> (100 m per cell, 10-minute steps).
              </p>
              <p>
                <strong>Core safety principle:</strong> This application never autonomously dispatches firefighting units, issues evacuation orders, or disguises simulated data as live satellite observations.
              </p>
              <ul className="list-disc pl-5 space-y-1 text-[12px]">
                <li>Switch incidents using the recessed <strong>Active Incident</strong> card in the pine sidebar.</li>
                <li>Use <strong>Forestverse</strong> to inspect 12 GIS layers and individual 100 m cells.</li>
                <li>Use <strong>AI Agent Control</strong> & <strong>Response Plan Centre</strong> to review conflicts and log approvals.</li>
                <li>Toggle offline / FastAPI backend sync inside <strong>System Settings</strong>.</li>
              </ul>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <ActionButton variant="secondary" onClick={() => setHelpOpen(false)}>Close</ActionButton>
              <ActionButton
                variant="primary"
                onClick={() => {
                  setHelpOpen(false)
                  setActivePage('fire-simulation')
                }}
              >
                <Play className="h-3.5 w-3.5" /> Launch Simulation
              </ActionButton>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
