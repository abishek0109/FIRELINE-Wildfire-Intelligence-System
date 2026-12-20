import React, { useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Edit3,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import {
  ActionButton,
  DataHonestyBanner,
  DataStatusBadge,
  PageHeader,
  Panel,
  SyncStateBadge,
} from '../components/ui/Primitives'

export function ResponsePlanCentre() {
  const { activePlan, selectedIncident, settings, submitPlanDecision, setActivePage, runAgentsNow } = useFireline()
  const [comments, setComments] = useState('')
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleDecision = async (decision: 'APPROVE' | 'MODIFY' | 'REJECT') => {
    setSubmitting(true)
    setFeedback(null)
    const res = await submitPlanDecision(decision, comments)
    setSubmitting(false)
    if (res.ok) {
      setFeedback({
        type: 'ok',
        msg: `Plan v${activePlan?.version} marked as ${decision}. Decision recorded in audit log. No physical firefighting units were autonomously dispatched.`,
      })
      setComments('')
    } else {
      setFeedback({ type: 'err', msg: res.error ?? 'Unable to record decision.' })
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="OPERATIONS / HUMAN APPROVAL"
        title="Response Plan Centre"
        subtitle="Human-in-the-loop review, conflict resolution & versioned audit decisions."
        badge={<DataStatusBadge status="SIMULATED" />}
        actions={
          <>
            <ActionButton variant="secondary" onClick={() => setActivePage('ai-agents')}>
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Agents
            </ActionButton>
            <ActionButton variant="secondary" onClick={runAgentsNow}>
              Regenerate Draft Plan
            </ActionButton>
          </>
        }
      />

      <DataHonestyBanner
        compact
        text="MANDATORY HUMAN AUTHORITY — Approving a plan here updates simulation governance records ONLY. FIRELINE never autonomously dispatches physical firefighting teams or issues evacuation orders."
      />

      {!activePlan ? (
        <Panel title="No Draft Plan Available">
          <div className="py-10 text-center space-y-3">
            <p className="text-xs text-[#66736D]">Run the 7-agent cycle to generate a consolidated response plan for {selectedIncident.id}.</p>
            <ActionButton variant="primary" onClick={runAgentsNow}>Generate Plan Now</ActionButton>
          </div>
        </Panel>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-8 space-y-5">
            <Panel
              title={`Plan ${activePlan.id} · Version ${activePlan.version}`}
              subtitle={`Incident: ${selectedIncident.id} (${selectedIncident.name}) · Created ${new Date(activePlan.createdAt).toLocaleTimeString('en-IN', { hour12: false })}`}
              badge={
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                    activePlan.status === 'APPROVED'
                      ? 'border-[#C1E4D2] bg-[#E6F4EE] text-[#166534]'
                      : activePlan.status === 'REJECTED'
                        ? 'border-[#F6C8C8] bg-[#FEECEC] text-[#B91C1C]'
                        : activePlan.status === 'MODIFIED'
                          ? 'border-[#CFE0FA] bg-[#EBF3FD] text-[#1D4ED8]'
                          : 'border-[#F4DFB4] bg-[#FEF5E6] text-[#9A6008]'
                  }`}
                >
                  {activePlan.status}
                </span>
              }
            >
              <p className="text-[13px] text-[#263B32] leading-relaxed">{activePlan.summary}</p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                {activePlan.targetZones.map((z) => (
                  <span key={z} className="rounded-lg bg-[#F2F6F3] border border-[#DDE5E0] px-2.5 py-0.5 text-[11px] font-medium text-[#1D322A]">
                    Target: {z}
                  </span>
                ))}
                <span className="rounded-full bg-[#EBF3FD] border border-[#CFE0FA] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#1D4ED8]">
                  Confidence: {activePlan.confidencePct}%
                </span>
              </div>
            </Panel>

            <Panel title="Proposed Resource Assignments (Advisory)" subtitle="Draft task sheets awaiting officer authorisation">
              <div className="space-y-2.5">
                {activePlan.assignments.map((a) => (
                  <div key={a.unitId} className="rounded-xl border border-[#E6ECE8] bg-[#FAFBF9] p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-[#1F6B4E] mr-2">{a.unitId}</span>
                        <span className="font-semibold text-[#12201B]">{a.unitName}</span>
                      </div>
                      <span className="rounded-full bg-[#FEF3E6] border border-[#F6D7AE] px-2.5 py-0.5 text-[10px] font-semibold text-[#B45309]">
                        Zone: {a.targetZone}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[12px] text-[#3B4E46]">{a.task}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {a.constraints.map((c) => (
                        <span key={c} className="rounded-md bg-white border border-[#DCE3DF] px-2 py-0.5 text-[10px] text-[#45564F]">
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <Panel title={`Unresolved Conflicts (${activePlan.conflicts.length})`} subtitle="Must be reviewed prior to approval">
                {activePlan.conflicts.length === 0 ? (
                  <p className="text-xs font-medium text-[#166534]">No conflicts detected across agent findings.</p>
                ) : (
                  <div className="space-y-2.5">
                    {activePlan.conflicts.map((c) => (
                      <div key={c.id} className="rounded-lg border border-[#F6C8C8] bg-[#FFF7F7] p-3 text-[11px]">
                        <div className="flex items-center gap-1.5 font-semibold text-[#7F1D1D]">
                          <AlertTriangle className="h-3.5 w-3.5 text-[#DC2626]" /> {c.title}
                        </div>
                        <p className="mt-1 text-[#4B5E56]">{c.description}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel title="Safety Rules & Assumptions" subtitle="Non-overridable guardrails">
                <div className="space-y-2 text-[11px]">
                  {activePlan.constraints.map((c) => (
                    <div key={c} className="flex items-start gap-2 text-[#1F2F2A]">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#C27803] mt-0.5" />
                      <span>{c}</span>
                    </div>
                  ))}
                  <div className="pt-2 border-t border-[#E6ECE8] space-y-1 text-[#66736D]">
                    {activePlan.assumptions.map((a, i) => (
                      <p key={i}>• {a}</p>
                    ))}
                  </div>
                </div>
              </Panel>
            </div>
          </div>

          <div className="xl:col-span-4 space-y-5">
            <Panel title="Authorisation Decision" subtitle={`Active user: ${settings.activeUser.name} (${settings.activeUser.role})`}>
              <div className="space-y-3 text-xs">
                {!settings.activeUser.canApprovePlans && (
                  <div className="rounded-lg border border-[#F4DFB4] bg-[#FFFBF2] p-3 text-[11px] text-[#8A5A0A]">
                    Read-only role active. Switch to Incident Commander or Operations Officer via the top-right avatar to authorise plans.
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                    Officer Comments / Conditions
                  </label>
                  <textarea
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    rows={4}
                    placeholder="Document terrain checks, radio confirmations, or modification conditions..."
                    className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] p-2.5 text-xs text-[#14231D] placeholder-[#84928C] outline-none focus:border-[#1F6B4E] focus:bg-white"
                  />
                </div>

                {feedback && (
                  <div
                    className={`rounded-lg border p-3 text-[11px] ${
                      feedback.type === 'ok'
                        ? 'border-[#C1E4D2] bg-[#E6F4EE] text-[#166534]'
                        : 'border-[#F6C8C8] bg-[#FEECEC] text-[#991B1B]'
                    }`}
                  >
                    {feedback.msg}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2">
                  <ActionButton
                    variant="primary"
                    size="md"
                    disabled={submitting || !settings.activeUser.canApprovePlans}
                    onClick={() => handleDecision('APPROVE')}
                  >
                    <CheckCircle2 className="h-4 w-4" /> Approve Plan (Simulation Only)
                  </ActionButton>
                  <ActionButton
                    variant="secondary"
                    size="md"
                    disabled={submitting || !settings.activeUser.canApprovePlans}
                    onClick={() => handleDecision('MODIFY')}
                  >
                    <Edit3 className="h-4 w-4 text-[#2563EB]" /> Request Modification
                  </ActionButton>
                  <ActionButton
                    variant="danger"
                    size="md"
                    disabled={submitting || !settings.activeUser.canApprovePlans}
                    onClick={() => handleDecision('REJECT')}
                  >
                    <XCircle className="h-4 w-4" /> Reject Plan
                  </ActionButton>
                </div>
              </div>
            </Panel>

            <Panel title="Decision Audit Trail" subtitle={`${activePlan.decisionHistory.length} recorded decision(s)`}>
              {activePlan.decisionHistory.length === 0 ? (
                <div className="py-6 text-center text-[11px] text-[#7A8781]">
                  <ShieldCheck className="mx-auto mb-1.5 h-5 w-5 text-[#9FB0A7]" />
                  No decisions recorded for v{activePlan.version} yet.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto">
                  {activePlan.decisionHistory.map((d) => (
                    <div key={d.id} className="rounded-lg border border-[#E6ECE8] bg-[#FAFBF9] p-3 text-[11px] space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#12201B]">{d.decision}</span>
                        <SyncStateBadge state={d.syncState} />
                      </div>
                      <div className="text-[#4B5E56]">{d.user} · {d.role}</div>
                      <p className="text-[#1F2F2A]">{d.comments}</p>
                      <div className="font-mono text-[10px] text-[#7A8781]">
                        v{d.planVersion} · {new Date(d.timestamp).toLocaleString('en-IN')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  )
}
