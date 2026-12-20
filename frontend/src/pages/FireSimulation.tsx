import React, { useState } from 'react'
import {
  Crosshair,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Wind,
} from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useFireline } from '../store/FirelineContext'
import { GridCanvas64 } from '../components/map/GridCanvas64'
import { DEMO_SCENARIOS } from '../engine/scenarios'
import { compassDirectionLabel } from '../engine/simulator'
import {
  ActionButton,
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function FireSimulation() {
  const {
    landscape,
    simState,
    simConfig,
    setSimConfig,
    simRunning,
    simSpeedMs,
    setSimSpeedMs,
    startSim,
    pauseSim,
    resumeSim,
    resetSim,
    stepSimForward,
    selectScenario,
    setIgnitionPoint,
    selectedCell,
    setSelectedCell,
    units,
    waterSources,
    assets,
  } = useFireline()

  const [igniteMode, setIgniteMode] = useState(true)
  const latest = simState.history[simState.history.length - 1]

  const chartData = simState.history.map((h) => ({
    step: `T+${h.elapsedMin}m`,
    burnedAreaHa: h.burnedAreaHa,
    activeCells: h.activeCells,
    containedCells: h.containedCells,
  }))

  const handleCellClick = (r: number, c: number) => {
    if (igniteMode) setIgnitionPoint(r, c)
    else setSelectedCell([r, c])
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="INTELLIGENCE / SIMULATION ENGINE"
        title="Fire Simulation"
        subtitle="Deterministic 64 × 64 wildfire propagation sandbox · 100 m per cell · 10-minute steps."
        badge={<DataStatusBadge status="SIMULATED" />}
        actions={
          <>
            <ActionButton
              variant={igniteMode ? 'primary' : 'secondary'}
              onClick={() => setIgniteMode((v) => !v)}
            >
              <Crosshair className="h-3.5 w-3.5" />
              {igniteMode ? 'Ignition Mode: ON' : 'Inspect Mode'}
            </ActionButton>
            {!simRunning ? (
              <ActionButton variant="primary" onClick={simState.step === 0 ? startSim : resumeSim}>
                <Play className="h-3.5 w-3.5" /> {simState.step === 0 ? 'Start' : 'Resume'}
              </ActionButton>
            ) : (
              <ActionButton variant="danger" onClick={pauseSim}>
                <Pause className="h-3.5 w-3.5" /> Pause
              </ActionButton>
            )}
            <ActionButton variant="secondary" onClick={stepSimForward} disabled={simRunning}>
              <StepForward className="h-3.5 w-3.5" /> Step +10m
            </ActionButton>
            <ActionButton variant="secondary" onClick={() => resetSim()}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </ActionButton>
          </>
        }
      />

      <DataHonestyBanner
        compact
        text="DETERMINISTIC DEMONSTRATION MODEL — Cellular automata propagation driven by slope, wind vector, moisture and fuel flammability. Not a certified physics solver."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard label="Current step" value={latest.step} sublabel="Max 36 steps (6 hrs)" icon={<StepForward className="h-5 w-5" />} />
        <MetricCard label="Elapsed time" value={`${latest.elapsedMin}m`} sublabel="10 min per step" icon={<Play className="h-5 w-5" />} accent="cyan" />
        <MetricCard label="Active cells" value={latest.activeCells} sublabel="Currently flaming" icon={<Crosshair className="h-5 w-5" />} accent="red" />
        <MetricCard label="Burned area" value={`${latest.burnedAreaHa} ha`} sublabel={`${latest.burnedCells} burned`} icon={<Wind className="h-5 w-5" />} accent="orange" />
        <MetricCard label="Perimeter" value={`${latest.perimeterKm} km`} sublabel="Boundary length" icon={<Crosshair className="h-5 w-5" />} accent="emerald" />
        <MetricCard
          label="Status"
          value={simRunning ? 'RUNNING' : latest.activeCells === 0 && latest.step > 0 ? 'OUT' : 'PAUSED'}
          sublabel={simRunning ? `${Math.round(1000 / simSpeedMs * 10) / 10} steps/s` : 'Ready'}
          icon={<Pause className="h-5 w-5" />}
          accent={simRunning ? 'emerald' : 'default'}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title="64 × 64 Propagation Grid"
          subtitle={igniteMode ? 'Click any cell on the grid to place ignition origin and reset.' : 'Inspect cell mode active.'}
          className="xl:col-span-8"
        >
          <GridCanvas64
            landscape={landscape}
            layer="perimeter"
            fireStates={simState.states}
            selectedCell={selectedCell}
            onSelectCell={handleCellClick}
            units={units}
            waterSources={waterSources}
            assets={assets}
            windDirDeg={simConfig.windDirDeg}
            windSpeedKmh={simConfig.windSpeedKmh}
            mode={igniteMode ? 'ignite' : 'inspect'}
            height={500}
          />
        </Panel>

        <Panel title="Environmental & Playback Controls" subtitle="Adjust parameters live during simulation" className="xl:col-span-4">
          <div className="space-y-4 text-xs">
            <div>
              <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                Demonstration Scenario
              </label>
              <select
                value={simConfig.scenarioId}
                onChange={(e) => selectScenario(e.target.value)}
                className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-2 text-xs font-medium text-[#14231D] outline-none focus:border-[#1F6B4E]"
              >
                {DEMO_SCENARIOS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] text-[#66736D]">
                {DEMO_SCENARIOS.find((s) => s.id === simConfig.scenarioId)?.description}
              </p>
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="font-medium text-[#2F443B]">Wind Speed</span>
                <span className="font-mono font-bold text-[#12201B]">{simConfig.windSpeedKmh} km/h</span>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                value={simConfig.windSpeedKmh}
                onChange={(e) => setSimConfig((c) => ({ ...c, windSpeedKmh: Number(e.target.value) }))}
                className="w-full accent-[#1F6B4E]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="font-medium text-[#2F443B]">Wind Direction</span>
                <span className="font-mono font-bold text-[#2563EB]">
                  {simConfig.windDirDeg}° ({compassDirectionLabel(simConfig.windDirDeg)})
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={355}
                step={5}
                value={simConfig.windDirDeg}
                onChange={(e) => setSimConfig((c) => ({ ...c, windDirDeg: Number(e.target.value) }))}
                className="w-full accent-[#2563EB]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="font-medium text-[#2F443B]">Fuel Moisture</span>
                <span className="font-mono font-bold text-[#2563EB]">{simConfig.moisturePct}%</span>
              </div>
              <input
                type="range"
                min={8}
                max={60}
                value={simConfig.moisturePct}
                onChange={(e) => setSimConfig((c) => ({ ...c, moisturePct: Number(e.target.value) }))}
                className="w-full accent-[#2563EB]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="font-medium text-[#2F443B]">Fuel Multiplier</span>
                <span className="font-mono font-bold text-[#12201B]">×{simConfig.fuelMultiplier.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.6}
                step={0.05}
                value={simConfig.fuelMultiplier}
                onChange={(e) => setSimConfig((c) => ({ ...c, fuelMultiplier: Number(e.target.value) }))}
                className="w-full accent-[#C27803]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="font-medium text-[#2F443B]">Suppression Intensity</span>
                <span className="font-mono font-bold text-[#1F6B4E]">
                  {Math.round(simConfig.suppressionStrength * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={simConfig.suppressionStrength}
                onChange={(e) => setSimConfig((c) => ({ ...c, suppressionStrength: Number(e.target.value) }))}
                className="w-full accent-[#1F6B4E]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1.5">
                <span className="font-medium text-[#2F443B]">Playback Speed</span>
                <span className="font-mono text-[#66736D]">{simSpeedMs} ms/step</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: '0.5×', ms: 1600 },
                  { label: '1×', ms: 900 },
                  { label: '2.5×', ms: 360 },
                ].map((opt) => (
                  <button
                    key={opt.ms}
                    onClick={() => setSimSpeedMs(opt.ms)}
                    className={`rounded-lg border py-1.5 text-[11px] font-mono font-semibold transition-colors ${
                      simSpeedMs === opt.ms
                        ? 'border-[#1F6B4E] bg-[#1F6B4E] text-white'
                        : 'border-[#DCE3DF] bg-[#F8FAF8] text-[#3B4E46] hover:bg-[#EDF2EE]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Panel>
      </div>

      <Panel title="Simulation Progression Curve" subtitle="Cumulative affected area (ha) vs. active flaming cells per 10-minute step">
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid stroke="#E6ECE8" strokeDasharray="3 3" />
              <XAxis dataKey="step" tick={{ fill: '#64746E', fontSize: 11 }} />
              <YAxis tick={{ fill: '#64746E', fontSize: 11 }} />
              <Tooltip contentStyle={{ background: '#FFFFFF', border: '1px solid #D4DCD7', borderRadius: 8, fontSize: 12, color: '#14231D' }} />
              <Line type="monotone" dataKey="burnedAreaHa" stroke="#EA580C" strokeWidth={2.2} name="Burned Area (ha)" dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="activeCells" stroke="#DC2626" strokeWidth={2} name="Active Cells" dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="containedCells" stroke="#1F6B4E" strokeWidth={2} name="Contained Cells" dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Panel>
    </div>
  )
}
