import React, { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Clock, Cpu, Droplets, Flame, GitCompareArrows, ShieldCheck, Truck } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { DEMO_SCENARIOS } from '../engine/scenarios'
import { fetchBackendComparison } from '../services/api'
import {
  ActionButton,
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function ScenarioAnalysis() {
  const { comparisonScenarioId, comparisonResult, runComparisonForScenario, settings, isOffline } = useFireline()
  const [backendComp, setBackendComp] = useState<any>(null)
  const [loadingBackend, setLoadingBackend] = useState(false)

  const runLiveBackend = async (scenId: string) => {
    const scen = DEMO_SCENARIOS.find((s) => s.id === scenId) ?? DEMO_SCENARIOS[0]
    setLoadingBackend(true)
    const res = await fetchBackendComparison(settings.apiBaseUrl, {
      ignitionRow: scen.ignitionRow,
      ignitionCol: scen.ignitionCol,
      steps: 12,
      windSpeedKmh: scen.config.windSpeedKmh,
      windDirDeg: scen.config.windDirDeg,
      moisturePct: scen.config.moisturePct,
      tempC: scen.config.tempC,
      humidityPct: scen.config.humidityPct,
      seed: 42,
      useMlModel: true,
    })
    setBackendComp(res)
    setLoadingBackend(false)
  }

  useEffect(() => {
    if (!isOffline) {
      runLiveBackend(comparisonScenarioId)
    } else {
      setBackendComp(null)
    }
  }, [isOffline, comparisonScenarioId])

  const handleRerun = (id: string) => {
    runComparisonForScenario(id)
    if (!isOffline) runLiveBackend(id)
  }

  const usingBackend = !isOffline && Boolean(backendComp)
  const b = usingBackend ? backendComp.baseline : comparisonResult.baseline
  const o = usingBackend ? backendComp.optimised : comparisonResult.optimised
  const d = usingBackend ? backendComp.deltas : comparisonResult.deltas
  const init = usingBackend ? backendComp.initialConditions : comparisonResult.initialConditions

  const bUnits = usingBackend ? b.unitsDeployed : b.resourcesUsed
  const oUnits = usingBackend ? o.unitsDeployed : o.resourcesUsed

  const timelineData = b.timeline.map((snap: any, idx: number) => ({
    time: `T+${snap.elapsedMin}m`,
    baselineHa: snap.burnedAreaHa,
    optimisedHa: o.timeline[idx]?.burnedAreaHa ?? snap.burnedAreaHa,
  }))

  const barData = [
    { metric: 'Burned (ha)', Baseline: b.burnedAreaHa, Optimised: o.burnedAreaHa },
    { metric: 'Water (kL)', Baseline: b.waterUsedKL, Optimised: o.waterUsedKL },
    { metric: 'Travel (km)', Baseline: b.travelDistanceKm, Optimised: o.travelDistanceKm },
    ...(usingBackend
      ? [{ metric: 'Perimeter (km)', Baseline: b.perimeterKm, Optimised: o.perimeterKm }]
      : [{ metric: 'Protection (%)', Baseline: b.protectionEffectivenessPct, Optimised: o.protectionEffectivenessPct }]),
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="OPERATIONS / SCENARIO COMPARISON"
        title="Scenario Analysis"
        subtitle={
          usingBackend
            ? 'Live backend comparison: real 64×64 terrain + ML spread model + Hungarian/Dijkstra dispatch (resources.csv).'
            : 'Controlled deterministic comparison using identical initial conditions & official resources.csv coordinates.'
        }
        badge={<DataStatusBadge status={usingBackend ? 'CACHED' : 'SIMULATED'} />}
        actions={
          <div className="flex items-center gap-2">
            <select
              value={comparisonScenarioId}
              onChange={(e) => handleRerun(e.target.value)}
              className="rounded-lg border border-[#D4DCD7] bg-white px-3 py-1.5 text-xs font-medium text-[#14231D] outline-none focus:border-[#1F6B4E]"
            >
              {DEMO_SCENARIOS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <ActionButton variant="primary" onClick={() => handleRerun(comparisonScenarioId)} disabled={loadingBackend}>
              <GitCompareArrows className={`h-3.5 w-3.5 ${loadingBackend ? 'animate-spin' : ''}`} />
              {loadingBackend ? 'Computing...' : 'Re-run Comparison'}
            </ActionButton>
          </div>
        }
      />

      <DataHonestyBanner
        compact
        text={
          usingBackend
            ? 'BACKEND ML + HUNGARIAN/DIJKSTRA ACTIVE — Scenario A (0 units) and Scenario B (real resources.csv U1–U6 dispatch) ran on identical initial conditions with logistic_regression_calibrated. Zero hardcoded metrics.'
            : 'OFFLINE BROWSER ENGINE — Zero hardcoded travel distances or deltas. Turn off Force Offline Mode in System Settings to switch to the backend ML + Hungarian/Dijkstra solver.'
        }
      />

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl border border-[#E4E9E5] bg-white px-4 py-2.5 text-[11px] font-mono text-[#4B5E56] shadow-card">
        <span className="inline-flex items-center gap-1.5 text-[#1F6B4E] uppercase font-sans font-bold text-[10px]">
          <Cpu className="h-3.5 w-3.5" /> {usingBackend ? 'BACKEND ML + HUNGARIAN' : 'OFFLINE BROWSER'}:
        </span>
        <span>Wind: <strong className="text-[#12201B]">{init.windSpeedKmh} km/h @ {init.windDirDeg}°</strong></span>
        <span>Moisture: <strong className="text-[#12201B]">{init.moisturePct}%</strong></span>
        <span>Temp: <strong className="text-[#12201B]">{init.tempC}°C</strong></span>
        <span>RH: <strong className="text-[#12201B]">{init.humidityPct}%</strong></span>
        <span>Duration: <strong className="text-[#12201B]">120 min (12 steps)</strong></span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard
          label="Area saved"
          value={`${d.burnedAreaReductionPct}%`}
          sublabel={`${b.burnedAreaHa} → ${o.burnedAreaHa} ha`}
          icon={<Flame className="h-5 w-5" />}
          accent={d.burnedAreaReductionPct > 0 ? 'emerald' : 'default'}
        />
        <MetricCard
          label="Containment"
          value={d.containmentTimeSavedMin !== null ? `${d.containmentTimeSavedMin}m` : 'Open'}
          sublabel={`Opt: ${o.containmentTimeMin ? `${o.containmentTimeMin}m` : '>120m'}`}
          icon={<Clock className="h-5 w-5" />}
          accent="cyan"
        />
        <MetricCard
          label="Water delta"
          value={`${d.waterDeltaKL > 0 ? '+' : ''}${d.waterDeltaKL} kL`}
          sublabel={`${b.waterUsedKL} vs ${o.waterUsedKL}`}
          icon={<Droplets className="h-5 w-5" />}
          accent="orange"
        />
        <MetricCard
          label="Resources"
          value={`${bUnits} vs ${oUnits}`}
          sublabel="Base vs Optimised"
          icon={<Truck className="h-5 w-5" />}
        />
        <MetricCard
          label="Travel dist."
          value={`${o.travelDistanceKm} km`}
          sublabel={`Base: ${b.travelDistanceKm} km`}
          icon={<Truck className="h-5 w-5" />}
        />
        <MetricCard
          label={usingBackend ? 'Perimeter saved' : 'Protection'}
          value={usingBackend ? `${d.perimeterDeltaKm} km` : `${d.protectionGainPts >= 0 ? '+' : ''}${d.protectionGainPts} pts`}
          sublabel={usingBackend ? `${b.perimeterKm} → ${o.perimeterKm} km` : `${o.protectedAssetsCount}/${o.totalAssetsCount} safe`}
          icon={<ShieldCheck className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Panel title="Cumulative Burned Area Trajectory" subtitle="Scenario A (Baseline) vs. Scenario B (Optimised)">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timelineData}>
                <CartesianGrid stroke="#E6ECE8" strokeDasharray="3 3" />
                <XAxis dataKey="time" tick={{ fill: '#5F6E67', fontSize: 11 }} />
                <YAxis tick={{ fill: '#5F6E67', fontSize: 11 }} unit=" ha" />
                <Tooltip contentStyle={{ background: '#FFFFFF', border: '1px solid #D4DCD7', borderRadius: 8, fontSize: 12, color: '#14231D' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="baselineHa" name="Scenario A: Baseline" stroke="#DC2626" strokeWidth={2.2} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="optimisedHa" name="Scenario B: Optimised" stroke="#1F6B4E" strokeWidth={2.2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Side-by-Side Performance Metrics" subtitle="Direct comparison of outcome and resource cost">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData}>
                <CartesianGrid stroke="#E6ECE8" strokeDasharray="3 3" />
                <XAxis dataKey="metric" tick={{ fill: '#5F6E67', fontSize: 11 }} />
                <YAxis tick={{ fill: '#5F6E67', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: '#FFFFFF', border: '1px solid #D4DCD7', borderRadius: 8, fontSize: 12, color: '#14231D' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Baseline" fill="#D97706" radius={[5, 5, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Optimised" fill="#1F6B4E" radius={[5, 5, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel title="Calculated Outcome Matrix" subtitle={usingBackend ? 'Computed by backend Hungarian + Dijkstra + ML simulator' : `Scenario: ${comparisonResult.scenarioName}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                <th className="py-2.5 pr-4">Metric</th>
                <th className="py-2.5 px-3">Scenario A (Baseline)</th>
                <th className="py-2.5 px-3">Scenario B (Optimised)</th>
                <th className="py-2.5 pl-3">Calculated Delta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EF] font-mono">
              <tr className="hover:bg-[#F8FAF8]">
                <td className="py-3 pr-4 font-sans font-semibold text-[#14231D]">Total Burned Area</td>
                <td className="py-3 px-3 text-[#B91C1C] font-semibold">{b.burnedAreaHa} ha</td>
                <td className="py-3 px-3 text-[#166534] font-semibold">{o.burnedAreaHa} ha</td>
                <td className="py-3 pl-3 text-[#166534] font-bold">{d.burnedAreaReductionPct}% reduction</td>
              </tr>
              <tr className="hover:bg-[#F8FAF8]">
                <td className="py-3 pr-4 font-sans font-semibold text-[#14231D]">Containment Time</td>
                <td className="py-3 px-3 text-[#35463F]">{b.containmentTimeMin ? `${b.containmentTimeMin} min` : 'Uncontained (>120m)'}</td>
                <td className="py-3 px-3 text-[#35463F]">{o.containmentTimeMin ? `${o.containmentTimeMin} min` : 'Uncontained (>120m)'}</td>
                <td className="py-3 pl-3 text-[#2563EB] font-semibold">{d.containmentTimeSavedMin !== null ? `${d.containmentTimeSavedMin} min saved` : 'Pending full stop'}</td>
              </tr>
              <tr className="hover:bg-[#F8FAF8]">
                <td className="py-3 pr-4 font-sans font-semibold text-[#14231D]">Estimated Water Consumption</td>
                <td className="py-3 px-3 text-[#35463F]">{b.waterUsedKL} kL</td>
                <td className="py-3 px-3 text-[#35463F]">{o.waterUsedKL} kL</td>
                <td className="py-3 pl-3 text-[#B45309] font-semibold">{d.waterDeltaKL >= 0 ? '+' : ''}{d.waterDeltaKL} kL</td>
              </tr>
              <tr className="hover:bg-[#F8FAF8]">
                <td className="py-3 pr-4 font-sans font-semibold text-[#14231D]">Total Travel Distance</td>
                <td className="py-3 px-3 text-[#35463F]">{b.travelDistanceKm} km</td>
                <td className="py-3 px-3 text-[#35463F]">{o.travelDistanceKm} km</td>
                <td className="py-3 pl-3 text-[#5F6E67]">+{(o.travelDistanceKm - b.travelDistanceKm).toFixed(2)} km</td>
              </tr>
              <tr className="hover:bg-[#F8FAF8]">
                <td className="py-3 pr-4 font-sans font-semibold text-[#14231D]">Resources Committed</td>
                <td className="py-3 px-3 text-[#35463F]">{bUnits} units</td>
                <td className="py-3 px-3 text-[#35463F]">{oUnits} units</td>
                <td className="py-3 pl-3 text-[#5F6E67]">+{oUnits - bUnits} units</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  )
}
