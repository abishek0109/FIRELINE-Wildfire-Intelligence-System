import React, { useMemo, useState } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { AlertTriangle, Clock, Flame, TrendingUp, Wind } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { GridCanvas64 } from '../components/map/GridCanvas64'
import { compassDirectionLabel } from '../engine/simulator'
import { GRID_SIZE } from '../engine/landscape'
import {
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
  RiskBadge,
} from '../components/ui/Primitives'

const HORIZONS = [10, 20, 30, 40, 50, 60]

export function Flamecast() {
  const {
    landscape,
    simState,
    simConfig,
    forecast,
    selectedIncident,
    selectedCell,
    setSelectedCell,
    assets,
    units,
    waterSources,
  } = useFireline()

  const [horizonMin, setHorizonMin] = useState(60)

  const horizonIdx = Math.min(forecast.snapshots.length - 1, horizonMin / 10)
  const snap = forecast.snapshots[horizonIdx] ?? forecast.snapshots[forecast.snapshots.length - 1]

  const avgIgnitionProb = useMemo(() => {
    const start = landscape[selectedIncident.gridRow * GRID_SIZE + selectedIncident.gridCol]
    const base = start ? start.ignitionRisk * 100 : 65
    const weatherMod = (35 - simConfig.moisturePct) * 0.65 + (simConfig.windSpeedKmh - 15) * 0.35
    return Math.round(Math.max(12, Math.min(97, base * 0.72 + 24 + weatherMod * 0.3)))
  }, [landscape, selectedIncident.gridCol, selectedIncident.gridRow, simConfig.moisturePct, simConfig.windSpeedKmh])

  const chartData = forecast.snapshots.map((s) => ({
    label: s.elapsedMin === 0 ? 'Now' : `+${s.elapsedMin}m`,
    areaHa: s.burnedAreaHa,
    activeCells: s.activeCells,
    perimeterKm: s.perimeterKm,
  }))

  const factors = [
    { name: 'Wind Speed & Alignment', value: `${simConfig.windSpeedKmh} km/h ${compassDirectionLabel(simConfig.windDirDeg)}`, impact: Math.min(100, Math.round((simConfig.windSpeedKmh / 45) * 100)), color: '#EA580C' },
    { name: 'Fuel Moisture Deficit', value: `${simConfig.moisturePct}% moisture`, impact: Math.min(100, Math.round(((50 - simConfig.moisturePct) / 40) * 100)), color: '#DC2626' },
    { name: 'Ambient Temperature & RH', value: `${simConfig.tempC}°C · ${simConfig.humidityPct}% RH`, impact: Math.min(100, Math.round(((simConfig.tempC - 15) / 25) * 100)), color: '#D97706' },
    { name: 'Topographic Slope & Fuel Load', value: `Multiplier ×${simConfig.fuelMultiplier.toFixed(2)}`, impact: Math.min(100, Math.round((simConfig.fuelMultiplier / 1.4) * 85)), color: '#1F6B4E' },
  ]

  const etaRows = assets
    .map((a) => ({
      ...a,
      etaMin: forecast.arrivalMap[a.gridRow * GRID_SIZE + a.gridCol],
    }))
    .sort((a, b) => {
      if (a.etaMin === -1 && b.etaMin === -1) return b.priorityScore - a.priorityScore
      if (a.etaMin === -1) return 1
      if (b.etaMin === -1) return -1
      return a.etaMin - b.etaMin
    })

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="INTELLIGENCE / FIRE PREDICTION"
        title="Flamecast"
        subtitle="Rule-based 60-minute spread envelope, arrival estimates & factor attribution (not a trained ML model)."
        badge={<DataStatusBadge status="SIMULATED" />}
      />

      <DataHonestyBanner
        compact
        text="RULE-BASED DEMONSTRATION FORECAST — Generated locally using deterministic slope, wind, moisture and fuel-load rules. No trained machine-learning model is connected."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Ignition probability"
          value={`${avgIgnitionProb}%`}
          sublabel="Rule-based local index (demo)"
          icon={<Flame className="h-5 w-5" />}
          accent={avgIgnitionProb >= 75 ? 'red' : 'orange'}
        />
        <MetricCard
          label={`Projected area (+${horizonMin}m)`}
          value={`${snap.burnedAreaHa} ha`}
          sublabel={`${snap.activeCells} active burning cells`}
          icon={<TrendingUp className="h-5 w-5" />}
          accent="orange"
        />
        <MetricCard
          label="Est. perimeter"
          value={`${snap.perimeterKm} km`}
          sublabel="Outer cell boundary length"
          icon={<Wind className="h-5 w-5" />}
          accent="emerald"
        />
        <MetricCard
          label="Forecast confidence"
          value={`${selectedIncident.confidencePct}%`}
          sublabel="Degrades past +40m horizon"
          icon={<Clock className="h-5 w-5" />}
          accent="cyan"
          badge={<RiskBadge level={selectedIncident.riskLevel} />}
        />
      </div>

      <Panel title="Forecast Horizon Timeline" subtitle="Select a forward projection window to inspect predicted spread footprint">
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {HORIZONS.map((m) => {
            const s = forecast.snapshots[m / 10]
            const active = horizonMin === m
            return (
              <button
                key={m}
                onClick={() => setHorizonMin(m)}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? 'border-[#1F6B4E] bg-[#1F6B4E] text-white shadow-sm'
                    : 'border-[#E4E9E5] bg-[#F8FAF8] text-[#283B33] hover:bg-[#EEF3EF]'
                }`}
              >
                <div className="font-mono text-xs font-bold">+{m} min</div>
                <div className={`mt-0.5 text-[11px] tabular-nums ${active ? 'text-[#D6EFE2]' : 'text-[#66736D]'}`}>
                  {s ? `${s.burnedAreaHa} ha` : '—'}
                </div>
              </button>
            )
          })}
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title={`Predicted Spread Envelope (+${horizonMin} min)`}
          subtitle="Orange = +10–20m arrival · Amber = +30–60m arrival · Red = active fire"
          className="xl:col-span-7"
        >
          <GridCanvas64
            landscape={landscape}
            layer="predicted"
            fireStates={simState.states}
            arrivalMap={forecast.arrivalMap}
            forecastHorizonMin={horizonMin}
            selectedCell={selectedCell}
            onSelectCell={(r, c) => setSelectedCell([r, c])}
            units={units}
            waterSources={waterSources}
            assets={assets}
            windDirDeg={simConfig.windDirDeg}
            windSpeedKmh={simConfig.windSpeedKmh}
            height={440}
          />
        </Panel>

        <div className="xl:col-span-5 flex flex-col gap-5">
          <Panel title="Area Growth Trajectory" subtitle="Hectares affected over +60 minute horizon">
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="fcAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1F6B4E" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#1F6B4E" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#E6ECE8" strokeDasharray="3 3" />
                  <XAxis dataKey="label" tick={{ fill: '#64746E', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#64746E', fontSize: 11 }} unit=" ha" />
                  <Tooltip
                    contentStyle={{ background: '#FFFFFF', border: '1px solid #D4DCD7', borderRadius: 8, fontSize: 12, color: '#14231D' }}
                  />
                  <Area type="monotone" dataKey="areaHa" stroke="#1F6B4E" fill="url(#fcAreaGrad)" strokeWidth={2.2} name="Area (ha)" isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel title="Key Influencing Factors" subtitle="Environmental input contribution (rule weights)">
            <div className="space-y-3.5">
              {factors.map((f) => (
                <div key={f.name}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-[#182B24]">{f.name}</span>
                    <span className="font-mono text-[11px] text-[#5F6E67]">{f.value}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EAEFEA] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(8, f.impact)}%`, backgroundColor: f.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      <Panel
        title="Predicted Fire Arrival Estimates"
        subtitle="Cross-referenced against Priority IQ asset inventory"
        footer="Source: Deterministic cellular-automata rule forecast on synthetic Nilgiris 64×64 grid. Arrival windows are advisory only."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                <th className="py-2.5 pr-4">Asset / Settlement</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Exposure</th>
                <th className="py-2.5 px-3">Grid Cell ETA</th>
                <th className="py-2.5 px-3">Baseline Estimate</th>
                <th className="py-2.5 pl-3">Advisory Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EF]">
              {etaRows.map((row) => (
                <tr key={row.id} className="hover:bg-[#F8FAF8]">
                  <td className="py-3 pr-4 font-semibold text-[#14231D]">{row.name}</td>
                  <td className="py-3 px-3 font-mono text-[10px] text-[#66736D]">{row.category}</td>
                  <td className="py-3 px-3"><RiskBadge level={row.exposureLevel} /></td>
                  <td className="py-3 px-3 font-mono">
                    {row.etaMin === 0 ? (
                      <span className="text-[#DC2626] font-bold">Impacted now</span>
                    ) : row.etaMin > 0 ? (
                      <span className="text-[#C2410C] font-bold">+{row.etaMin} min</span>
                    ) : (
                      <span className="text-[#7A8781]">&gt; 60 min</span>
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono text-[#3F5149]">
                    {row.arrivalEstimateMin ? `+${row.arrivalEstimateMin} min` : 'Unlikely'}
                  </td>
                  <td className="py-3 pl-3 text-[11px] text-[#5F6E67]">
                    <span className="inline-flex items-center gap-1.5">
                      {row.exposureLevel === 'CRITICAL' && <AlertTriangle className="h-3.5 w-3.5 text-[#DC2626] shrink-0" />}
                      {row.protectionNotes}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  )
}
