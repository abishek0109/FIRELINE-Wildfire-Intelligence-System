import React, { useState } from 'react'
import { AlertTriangle, Bot, CheckCircle2, Play, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { AgentStatus } from '../types/fireline'
import {
  ActionButton,
  DataHonestyBanner,
  DataStatusBadge,
  PageHeader,
  Panel,
  RiskBadge,
} from '../components/ui/Primitives'

export function AgentControl() {
  const { agents, conflicts, runAgentsNow, setActivePage, activePlan } = useFireline()
  const [selectedAgentId, setSelectedAgentId] = useState(agents[0]?.id ?? '')

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) ?? agents[0]
  const coreAgents = agents.filter((a) => a.tier === 'CORE')
  const extendedAgents = agents.filter((a) => a.tier === 'EXTENDED')

  const statusBadge = (st: AgentStatus) => {
    const map: Record<AgentStatus, string> = {
      Active: 'bg-[#EBF3FD] text-[#1D4ED8] border-[#CFE0FA]',
      Idle: 'bg-[#F0F3F1] text-[#5E6D66] border-[#DCE3DF]',
      Processing: 'bg-[#FEF3E6] text-[#B45309] border-[#F6D7AE]',
      Completed: 'bg-[#E6F4EE] text-[#166534] border-[#C6E6D6]',
      Degraded: 'bg-[#FEF5E6] text-[#9A6008] border-[#F4DFB4]',
      Unavailable: 'bg-[#FEECEC] text-[#B91C1C] border-[#F6C8C8]',
    }
    return (
      <span className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${map[st]}`}>
        {st}
      </span>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="OPERATIONS / MULTI-AGENT COORDINATION"
        title="AI Agent Control"
        subtitle="7 structured software agents (3 Core + 4 Extended) exchanging typed findings with deterministic safety locks."
        badge={<DataStatusBadge status="SIMULATED" />}
        actions={
          <>
            <ActionButton variant="secondary" onClick={() => setActivePage('response-plans')}>
              <ShieldCheck className="h-3.5 w-3.5 text-[#1F6B4E]" />
              Response Plan Centre {activePlan ? `(v${activePlan.version})` : ''}
            </ActionButton>
            <ActionButton variant="primary" onClick={runAgentsNow}>
              <Play className="h-3.5 w-3.5" /> Execute Agent Cycle
            </ActionButton>
          </>
        }
      />

      <DataHonestyBanner
        compact
        text="STRUCTURED DETERMINISTIC AGENTS — Agents exchange typed JSON findings over shared incident state (no unrestricted free-form chat). Safety constraints cannot be overridden by an LLM."
      />

      {conflicts.length > 0 && (
        <Panel
          title={`Detected Inter-Agent Conflicts (${conflicts.length})`}
          subtitle="Escalated automatically to the Incident Commander Agent & human Approval Centre"
          badge={<span className="rounded-full bg-[#FEECEC] border border-[#F6C8C8] px-2.5 py-0.5 text-[10px] font-bold text-[#B91C1C]">Human Review Required</span>}
        >
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {conflicts.map((c) => (
              <div key={c.id} className="rounded-xl border border-[#F6C8C8] bg-[#FFF7F7] p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold text-[#B91C1C]">{c.safetyRuleId}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${c.severity === 'HIGH' ? 'bg-[#FEECEC] text-[#991B1B]' : 'bg-[#FEF3E6] text-[#B45309]'}`}>
                    {c.severity}
                  </span>
                </div>
                <div className="font-semibold text-[#14231D]">{c.title}</div>
                <p className="text-[11px] text-[#4B5E56] leading-snug">{c.description}</p>
                <div className="pt-1 text-[10px] font-medium text-[#9A6008] flex items-start gap-1">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#C27803]" />
                  <span>{c.resolutionRequirement}</span>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7 space-y-5">
          <Panel title="Core Three-Agent Architecture" subtitle="Fire Behaviour · Resource Allocation · Incident Commander">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {coreAgents.map((ag) => {
                const isSel = ag.id === selectedAgent?.id
                return (
                  <button
                    key={ag.id}
                    onClick={() => setSelectedAgentId(ag.id)}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-colors ${
                      isSel ? 'border-[#1F6B4E] bg-[#F4F9F6]' : 'border-[#E6ECE8] bg-white hover:bg-[#F8FAF8]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#E6F4EE] text-[#1F6B4E]">
                          <Bot className="h-4 w-4" />
                        </div>
                        {statusBadge(ag.status)}
                      </div>
                      <h4 className="text-[13px] font-bold text-[#12201B]">{ag.name}</h4>
                      <p className="mt-1 text-[11px] text-[#5F6E67] line-clamp-2">{ag.currentTask}</p>
                    </div>
                    <div className="mt-3 pt-2 border-t border-[#EAEFEA] text-[10px] font-mono text-[#6B7972]">
                      {ag.latestEvent}
                    </div>
                  </button>
                )
              })}
            </div>
          </Panel>

          <Panel title="Extended Specialist Agents (4)" subtitle="Safety · Evacuation · Field Coordination · Comms & Intelligence">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {extendedAgents.map((ag) => {
                const isSel = ag.id === selectedAgent?.id
                return (
                  <button
                    key={ag.id}
                    onClick={() => setSelectedAgentId(ag.id)}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-colors ${
                      isSel ? 'border-[#1F6B4E] bg-[#F4F9F6]' : 'border-[#E6ECE8] bg-white hover:bg-[#F8FAF8]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#1F6B4E]">{ag.tier}</span>
                        {statusBadge(ag.status)}
                      </div>
                      <h4 className="text-[13px] font-bold text-[#12201B]">{ag.name}</h4>
                      <p className="mt-1 text-[11px] text-[#5F6E67]">{ag.currentTask}</p>
                    </div>
                    <div className="mt-2.5 text-[10px] font-mono text-[#6B7972] truncate">
                      {ag.latestEvent}
                    </div>
                  </button>
                )
              })}
            </div>
          </Panel>
        </div>

        <Panel
          title={selectedAgent ? selectedAgent.name : 'Agent Detail'}
          subtitle={selectedAgent?.responsibility}
          className="xl:col-span-5"
          badge={selectedAgent ? statusBadge(selectedAgent.status) : undefined}
        >
          {selectedAgent && (
            <div className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg border border-[#E6ECE8] bg-[#F8FAF8] p-2.5">
                  <div className="text-[10px] font-semibold uppercase text-[#6B7972]">Last Execution</div>
                  <div className="mt-0.5 font-mono text-[11px] font-semibold text-[#14231D]">
                    {new Date(selectedAgent.lastExecution).toLocaleTimeString('en-IN', { hour12: false })}
                  </div>
                </div>
                <div className="rounded-lg border border-[#E6ECE8] bg-[#F8FAF8] p-2.5">
                  <div className="text-[10px] font-semibold uppercase text-[#6B7972]">Input Freshness</div>
                  <div className="mt-0.5 text-[11px] font-semibold text-[#B45309] truncate">{selectedAgent.inputFreshness}</div>
                </div>
              </div>

              <div className="rounded-xl border border-[#E6ECE8] bg-white p-3.5">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                  Output Summary
                </div>
                <p className="text-xs text-[#22352E] leading-relaxed">{selectedAgent.outputSummary}</p>
              </div>

              {selectedAgent.latestFinding ? (
                <>
                  <div className="rounded-xl border border-[#E6ECE8] bg-[#F8FAF8] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                        Structured Finding Payload
                      </span>
                      <RiskBadge level={selectedAgent.latestFinding.severity} />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {Object.entries(selectedAgent.latestFinding.metrics).map(([k, v]) => (
                        <div key={k} className="rounded-lg border border-[#E4E9E5] bg-white px-2.5 py-1.5 font-mono">
                          <div className="text-[9px] uppercase text-[#7A8781]">{k}</div>
                          <div className="text-xs font-bold text-[#12201B]">{String(v)}</div>
                        </div>
                      ))}
                    </div>
                    <div className="text-[10px] font-mono font-semibold text-[#2563EB]">
                      Confidence: {selectedAgent.latestFinding.confidencePct}%
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#E6ECE8] bg-white p-3.5 space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                      Structured Recommendations
                    </div>
                    {selectedAgent.latestFinding.recommendations.map((rec, i) => (
                      <div key={i} className="flex items-start gap-2 text-[11px] text-[#283B33]">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#1F6B4E] mt-0.5" />
                        <span>{rec}</span>
                      </div>
                    ))}
                  </div>

                  {selectedAgent.latestFinding.constraintsTriggered.length > 0 && (
                    <div className="rounded-xl border border-[#F6C8C8] bg-[#FEECEC] p-3">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#991B1B]">
                        <AlertTriangle className="h-3.5 w-3.5 text-[#DC2626]" /> Safety Constraints Triggered
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {selectedAgent.latestFinding.constraintsTriggered.map((c) => (
                          <span key={c} className="rounded-md bg-white border border-[#F2BEBE] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#991B1B]">
                            {c}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-[#CFD7D2] p-6 text-center text-[#6B7972]">
                  Click "Execute Agent Cycle" to generate structured findings.
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}
