import React, { useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Database, FileJson, FileSpreadsheet, Upload } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { DatasetRecord } from '../types/fireline'
import {
  ActionButton,
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function DataManagement() {
  const { datasets, uploadLocalDataset } = useFireline()
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [selectedId, setSelectedId] = useState(datasets[0]?.id ?? '')
  const [uploadMsg, setUploadMsg] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)

  const selected: DatasetRecord | undefined = datasets.find((d) => d.id === selectedId) ?? datasets[0]

  const liveCount = datasets.filter((d) => d.status === 'LIVE').length
  const cachedCount = datasets.filter((d) => d.status === 'CACHED').length
  const simCount = datasets.filter((d) => d.status === 'SIMULATED').length
  const unavailCount = datasets.filter((d) => d.status === 'UNAVAILABLE').length

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    setUploadMsg(null)
    try {
      const rec = await uploadLocalDataset(file)
      setSelectedId(rec.id)
      setUploadMsg(
        `Validated "${rec.filename}": ${rec.recordCount} record(s), ${rec.validation.missingValues} missing, ${rec.validation.duplicateRecords} duplicate(s), ${rec.validation.unitWarnings} unit warning(s).`
      )
    } catch (err) {
      setUploadMsg(`Failed to parse file: ${err instanceof Error ? err.message : 'Unknown error'}`)
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="PLATFORM / DATASET MANAGEMENT"
        title="Data Management"
        subtitle="Upload CSV/JSON datasets, inspect quality checks & enforce LIVE / CACHED / SIMULATED / UNAVAILABLE labelling."
        actions={
          <>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              className="hidden"
              onChange={handleFileChange}
            />
            <ActionButton variant="primary" onClick={() => fileRef.current?.click()} disabled={uploading}>
              <Upload className="h-3.5 w-3.5" /> {uploading ? 'Validating...' : 'Upload CSV / JSON'}
            </ActionButton>
          </>
        }
      />

      <DataHonestyBanner
        compact
        text="STRICT PROVENANCE RULE — Stale, cached, or synthetic datasets are never disguised as LIVE feeds. Live satellite ingestion is currently UNAVAILABLE in offline demo mode."
      />

      {uploadMsg && (
        <div className="rounded-lg border border-[#CFE0FA] bg-[#EBF3FD] px-4 py-2.5 text-xs font-medium text-[#1E40AF]">
          {uploadMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
        <MetricCard label="Live feeds" value={liveCount} sublabel="Connected real-time sources" icon={<Database className="h-5 w-5" />} accent="emerald" />
        <MetricCard label="Cached datasets" value={cachedCount} sublabel="Stored locally / uploaded" icon={<FileSpreadsheet className="h-5 w-5" />} accent="cyan" />
        <MetricCard label="Simulated" value={simCount} sublabel="Synthetic demo sets" icon={<FileJson className="h-5 w-5" />} accent="orange" />
        <MetricCard label="Unavailable" value={unavailCount} sublabel="Unconfigured external APIs" icon={<AlertTriangle className="h-5 w-5" />} accent="red" />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title="Landscape & Operational Datasets"
          badge={<DataStatusBadge status={selected?.status ?? 'SIMULATED'} />}
          className="xl:col-span-7"
          footer="Source: Local browser/SQLite dataset registry. Tabular records without valid CRS coordinates are flagged before map ingestion."
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                  <th className="py-2 pr-3">Dataset</th>
                  <th className="py-2 px-3">Rows</th>
                  <th className="py-2 px-3">Size</th>
                  <th className="py-2 pl-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF2EF]">
                {datasets.map((ds) => {
                  const isSel = ds.id === selected?.id
                  return (
                    <tr
                      key={ds.id}
                      onClick={() => setSelectedId(ds.id)}
                      className={`cursor-pointer transition-colors ${isSel ? 'bg-[#F1F7F3]' : 'hover:bg-[#F8FAF8]'}`}
                    >
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-[#12201B]">{ds.name}</div>
                        <div className="font-mono text-[10px] text-[#7A8781]">
                          {ds.filename} · {ds.freshnessLabel}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-[#263B32]">{ds.recordCount.toLocaleString()}</td>
                      <td className="py-3 px-3 font-mono tabular-nums text-[#5F6E67]">{ds.fileSizeKB} KB</td>
                      <td className="py-3 pl-3 text-right"><DataStatusBadge status={ds.status} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          title="Dataset Inspector"
          subtitle={selected ? `${selected.name} · ${selected.filename}` : 'Select a dataset'}
          className="xl:col-span-5"
          badge={selected ? <DataStatusBadge status={selected.status} /> : undefined}
        >
          {selected && (
            <div className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg border border-[#E6ECE8] bg-[#F8FAF8] p-3">
                  <div className="text-[10px] font-semibold uppercase text-[#6B7972]">Spatial Coverage</div>
                  <div className="mt-1 text-[11px] font-medium text-[#14231D]">{selected.spatialCoverage}</div>
                </div>
                <div className="rounded-lg border border-[#E6ECE8] bg-[#F8FAF8] p-3">
                  <div className="text-[10px] font-semibold uppercase text-[#6B7972]">Time Range</div>
                  <div className="mt-1 text-[11px] font-medium text-[#14231D]">{selected.timestampRange}</div>
                </div>
              </div>

              <div className="rounded-xl border border-[#E6ECE8] bg-white p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                    Validation Summary
                  </span>
                  {selected.validation.schemaValid ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#166534]">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Clean
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#B45309]">
                      <AlertTriangle className="h-3.5 w-3.5" /> Issues Found
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center font-mono">
                  <div className="rounded-lg bg-[#F6F8F6] border border-[#E6ECE8] p-2">
                    <div className="text-sm font-bold text-[#12201B]">{selected.validation.missingValues}</div>
                    <div className="text-[9px] text-[#6B7972]">Missing</div>
                  </div>
                  <div className="rounded-lg bg-[#F6F8F6] border border-[#E6ECE8] p-2">
                    <div className="text-sm font-bold text-[#12201B]">{selected.validation.duplicateRecords}</div>
                    <div className="text-[9px] text-[#6B7972]">Duplicates</div>
                  </div>
                  <div className="rounded-lg bg-[#F6F8F6] border border-[#E6ECE8] p-2">
                    <div className="text-sm font-bold text-[#12201B]">{selected.validation.unitWarnings}</div>
                    <div className="text-[9px] text-[#6B7972]">Unit Warns</div>
                  </div>
                </div>
                {selected.validation.issues.length > 0 && (
                  <ul className="space-y-1 text-[11px] text-[#8A5A0A] pt-1">
                    {selected.validation.issues.map((iss, i) => (
                      <li key={i}>• {iss}</li>
                    ))}
                  </ul>
                )}
              </div>

              {selected.previewRows && selected.previewRows.length > 0 && (
                <div className="rounded-xl border border-[#E6ECE8] bg-[#F8FAF8] p-3">
                  <div className="mb-1.5 text-[10px] font-semibold uppercase text-[#6B7972]">Sample Rows (First 5)</div>
                  <pre className="max-h-48 overflow-auto text-[10px] font-mono text-[#1E332B]">
                    {JSON.stringify(selected.previewRows, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}
