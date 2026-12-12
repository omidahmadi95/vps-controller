import type { FilesystemReport, Load } from './types'
import { daysUntilFull, metricText, pct, sinceText, steadyTrend } from './load'
import { Alert } from './state'
import './system.css'

// Boot partitions are a few hundred MB: in GB they would read "0,0 GB von 0,1 GB".
const gb = (v: number) => (v < 1e9 ? `${Math.round(v / 1e6)} MB` : metricText('diskFreeBytes', v))

function forecast(avail: number | null, perDay: number | null, swing: number | null | undefined): string {
  if (perDay == null) return ''
  if (!steadyTrend(perDay, swing)) return 'kein stetiger Trend (7 Tage)'
  const days = daysUntilFull(avail, perDay)
  if (days == null) return 'kein Zuwachs (7 Tage)'
  if (days < 1) return 'voll in < 1 Tag'
  return days > 365 ? 'voll in > 1 Jahr' : `voll in ~${Math.round(days)} Tagen`
}

export function FilesystemView({ load }: { load: Load<FilesystemReport> }) {
  const report = load.kind === 'ok' ? load.report : null
  return (
    <div className="sys">
      <div className="sys-toolbar">
        <span className="sys-source">Prometheus{report ? ` · Abfrage ${sinceText(report.checkedAt, new Date(report.checkedAt))}` : ''}</span>
      </div>
      {load.kind === 'loading' ? <div className="sys-loading" role="status"><span className="skel" /><span className="sr-only">Wird geladen</span></div>
        : load.kind === 'unreachable' ? <Alert detail={load.detail} checkedAt={load.checkedAt} />
          : report && (report.filesystems.length === 0 ? <p className="hint">Prometheus meldet keine Laufwerke.</p> : (
            <section className="sys-host" aria-label="Laufwerke">
              <dl className="sys-capacity fs-list">
                {report.filesystems.map((f) => {
                  const used = f.sizeBytes != null && f.availBytes != null ? f.sizeBytes - f.availBytes : null
                  // Capacity is context, not state: neutral bar, no invented threshold.
                  const share = used != null && f.sizeBytes ? Math.min(100, Math.max(0, (used / f.sizeBytes) * 100)) : null
                  return (
                    <div key={f.mountpoint}>
                      <dt><span className="fs-mount">{f.mountpoint}</span>
                        {f.inodesUsedPercent != null && <span className="cap-free">Inodes {pct(f.inodesUsedPercent)} belegt</span>}</dt>
                      <dd>
                        <span>{used == null || f.sizeBytes == null ? <span aria-label="Nicht verfügbar">—</span> : `${gb(used)} von ${gb(f.sizeBytes)}`}</span>
                        <span className="cap-free">{[f.availBytes != null ? `${gb(f.availBytes)} frei` : '', forecast(f.availBytes, f.availBytesPerDay, f.availSwingBytes)].filter(Boolean).join(' · ')}</span>
                        <span className="cap-bar" aria-hidden="true"><i style={{ width: `${share ?? 0}%` }} /></span>
                      </dd>
                    </div>
                  )
                })}
              </dl>
            </section>
          ))}
    </div>
  )
}