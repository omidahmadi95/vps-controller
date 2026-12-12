import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { HOSTINGER_URL } from './config'
import type { HostSnapshot, Load, MetricKey, SystemRange, SystemReport } from './types'
import { PERCENT, RANGE_LABEL, duration, latest, metricReference, metricText, pct, sinceText } from './load'
import { Alert } from './state'
import { TimeChart } from './TimeChart'
import './system.css'

const METRIC: Record<MetricKey, string> = {
  diskFreeBytes: 'Disk frei (/)',
  memoryAvailableBytes: 'RAM verfügbar',
  cpuPercent: 'CPU belegt',
  load1: 'Last (1 min)',
  swapUsedPercent: 'Swap belegt',
  cpuStealPercent: 'CPU-Steal',
}
const KEYS = Object.keys(METRIC) as MetricKey[]
const HOST: [keyof HostSnapshot, string, 'rate' | 'percent' | 'load' | 'duration'][] = [
  ['networkRxBytesPerSecond', 'Netzwerk · Empfang', 'rate'],
  ['networkTxBytesPerSecond', 'Netzwerk · Versand', 'rate'],
  ['diskReadBytesPerSecond', 'Disk · Lesen', 'rate'],
  ['diskWriteBytesPerSecond', 'Disk · Schreiben', 'rate'],
  ['uptimeSeconds', 'Uptime', 'duration'],
  ['load5', 'Last · 5 min', 'load'],
  ['load15', 'Last · 15 min', 'load'],
  ['cpuIoWaitPercent', 'CPU · I/O-Wartezeit', 'percent'],
  ['inodesUsedPercent', 'Inodes belegt', 'percent'],
]

/**
 * Capacity rows pair the newest range sample with the snapshot total, so a free figure carries its reference:
 * "10,0 GB" alone says nothing, "10,0 GB von 102,9 GB" is the sentence an operator needs.
 */
function capacityRows(report: SystemReport) {
  const at = report.checkedAt
  const total = report.host ?? {}
  const swapTotal = total.swapTotalBytes ?? null
  const swapUsed = latest(report.series.swapUsedPercent ?? [], at).value
  const raw = [
    { label: 'Speicher (/)', total: total.diskTotalBytes ?? null, free: latest(report.series.diskFreeBytes ?? [], at).value },
    { label: 'Arbeitsspeicher', total: total.memoryTotalBytes ?? null, free: latest(report.series.memoryAvailableBytes ?? [], at).value },
    { label: 'Swap', total: swapTotal, free: swapUsed == null || swapTotal == null ? null : swapTotal * (1 - swapUsed / 100) },
  ]
  return raw.map((r) => {
    const used = r.total != null && r.free != null ? r.total - r.free : null
    // Capacity is context, not state: the bar stays neutral and no threshold is invented here.
    const share = used != null && r.total ? Math.min(100, Math.max(0, (used / r.total) * 100)) : null
    return { ...r, used, share }
  })
}

export function SystemView({ load, range = '24h', onRangeChange }: {
  load: Load<SystemReport>; range?: SystemRange; onRangeChange?: (range: SystemRange) => void
}) {
  const [shown, setShown] = useState<MetricKey>('cpuPercent')
  const report = load.kind === 'ok' ? load.report : null
  const points = report?.series[shown] ?? []
  const top = PERCENT.includes(shown) ? 100 : Math.max(...points.map((p) => p[1]), 0) * 1.1 || 1
  return (
    <div className="sys">
      <div className="sys-toolbar">
        <span className="sys-source">Prometheus{report ? ` · Abfrage ${sinceText(report.checkedAt, new Date(report.checkedAt))}` : ''}</span>
        {HOSTINGER_URL && <a className="btn sys-panel" href={HOSTINGER_URL} target="_blank" rel="noreferrer">
          <ExternalLink size={14} strokeWidth={1.6} aria-hidden="true" />Hostinger</a>}
        <div className="sys-ranges" role="group" aria-label="Zeitraum für alle Messwerte">
          {(Object.keys(RANGE_LABEL) as SystemRange[]).map((r) => (
            <button type="button" key={r} aria-pressed={range === r} onClick={() => onRangeChange?.(r)}>{RANGE_LABEL[r]}</button>
          ))}
        </div>
      </div>
      {load.kind === 'loading' ? <div className="sys-loading" role="status"><span className="skel" /><span className="skel" /><span className="sr-only">Wird geladen</span></div>
        : load.kind === 'unreachable' ? <Alert detail={load.detail} checkedAt={load.checkedAt} />
          : report && <>
            <div className="sys-readings" role="group" aria-label="Messwert für die Kurve wählen">
              {KEYS.map((k) => {
                const { value, at } = latest(report.series[k] ?? [], report.checkedAt)
                return (
                  <button type="button" className="metric" key={k} aria-pressed={shown === k} onClick={() => setShown(k)}>
                    <span className="k">{METRIC[k]}</span>
                    <b className="v">{value == null ? 'Unbekannt' : metricText(k, value)}</b>
                    <span className="sys-reference">{metricReference(k, value, report.host)}</span>
                    <span className="at">{at == null ? 'keine Daten' : `${value == null ? 'zuletzt' : 'Stand'} ${sinceText(new Date(at * 1000).toISOString(), new Date(report.checkedAt))}`}</span>
                  </button>
                )
              })}
            </div>
            <section className="sys-chart" aria-labelledby="system-chart-heading">
              <h2 id="system-chart-heading">{METRIC[shown]} · {RANGE_LABEL[range]}</h2>
              <TimeChart name={METRIC[shown]} metric={shown} points={points} top={top} range={range} checkedAt={report.checkedAt} />
            </section>
            <section className="sys-host" aria-labelledby="system-host-heading">
              <h2 id="system-host-heading">Host <span>Momentaufnahme</span></h2>
              <dl className="sys-capacity">
                {capacityRows(report).map((r) => (
                  <div key={r.label}>
                    <dt>{r.label}</dt>
                    <dd>
                      <span>{r.used == null || r.total == null ? <span aria-label="Nicht verfügbar">—</span>
                        : `${metricText('diskFreeBytes', r.used)} von ${metricText('diskFreeBytes', r.total)}`}</span>
                      <span className="cap-free">{r.free != null ? `${metricText('diskFreeBytes', r.free)} frei` : ''}</span>
                      {/* Decorative: the figures beside it already say how full the volume is. */}
                      <span className="cap-bar" aria-hidden="true">
                        <i style={{ width: `${r.share ?? 0}%` }} />
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
              <dl>
                {HOST.map(([key, label, format]) => {
                  const value = report.host?.[key]
                  const text = value == null ? '—' : format === 'rate' ? `${(value / 1e6).toFixed(2).replace('.', ',')} MB/s`
                    : format === 'percent' ? pct(value) : format === 'duration' ? duration(value) : metricText('load1', value)
                  return <div key={key}><dt>{label}</dt><dd>{value == null ? <span aria-label="Nicht verfügbar">—</span> : text}</dd></div>
                })}
              </dl>
            </section>
          </>}
    </div>
  )
}