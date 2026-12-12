import { useState } from 'react'
import type { Load, MetricKey, MetricPoint, SystemReport } from './types'
import { clock, latest, metricText, segments } from './load'
import { Alert } from './state'

const METRIC: Record<MetricKey, string> = {
  diskFreeBytes: 'Disk frei (/)',
  memoryAvailableBytes: 'RAM verfügbar',
  cpuPercent: 'CPU belegt',
  load1: 'Last (1 min)',
}
const KEYS = Object.keys(METRIC) as MetricKey[]
const W = 880
const H = 260
const DAY = 24 * 3600
const PAD = { l: 38, r: 10, t: 16, b: 24 }

/** One 24 h line; gaps over ten minutes stay open. The text summary is the accessible reading. */
function Chart({ name, metric, points, checkedAt }: { name: string; metric: MetricKey; points: MetricPoint[]; checkedAt: string }) {
  if (points.length === 0) return <p className="empty">Keine Messwerte in den letzten 24 Stunden</p>
  const end = new Date(checkedAt).getTime() / 1000
  const values = points.map((p) => p[1])
  const top = metric === 'cpuPercent' ? 100 : Math.max(...values, 0) * 1.1 || 1
  const x = (t: number) => PAD.l + ((t - (end - DAY)) / DAY) * (W - PAD.l - PAD.r)
  const y = (v: number) => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b)
  const summary = `${name}, letzte 24 Stunden: tiefster Wert ${metricText(metric, Math.min(...values))}, höchster ${metricText(metric, Math.max(...values))}, letzter ${metricText(metric, values.at(-1)!)} um ${clock(new Date(points.at(-1)![0] * 1000).toISOString())}`
  return (
    <figure style={{ margin: 0 }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
        {[0, 0.5, 1].map((f) => (
          <line key={f} x1={PAD.l} x2={W - PAD.r} y1={PAD.t + f * (H - PAD.t - PAD.b)} y2={PAD.t + f * (H - PAD.t - PAD.b)} stroke="var(--line)" />
        ))}
        <text x="0" y={PAD.t + 4}>{metricText(metric, top)}</text>
        <text x="0" y={H - PAD.b + 3}>0</text>
        <text x={PAD.l} y={H - 4}>vor 24 h</text>
        <text x={(W + PAD.l) / 2} y={H - 4} textAnchor="middle">vor 12 h</text>
        <text x={W - PAD.r} y={H - 4} textAnchor="end">jetzt</text>
        {segments(points).map((run) =>
          run.length === 1
            ? <circle key={run[0][0]} cx={x(run[0][0])} cy={y(run[0][1])} r="2" fill="var(--text-2)" />
            : <path key={run[0][0]} d={run.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('')} fill="none" stroke="var(--text-2)" strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />,
        )}
        {/* the Jetzt marker: the one cobalt thing on a chart */}
        <rect x={W - PAD.r - 4} y={PAD.t - 8} width="8" height="8" transform={`rotate(45 ${W - PAD.r} ${PAD.t - 4})`} fill="var(--accent)" />
      </svg>
    </figure>
  )
}

export function SystemView({ load }: { load: Load<SystemReport> }) {
  const [shown, setShown] = useState<MetricKey>('cpuPercent')
  if (load.kind === 'loading') {
    return (
      <div>
        <div className="figs card" aria-hidden="true">
          {KEYS.map((k) => <div key={k}><span className="skel" /><span className="skel" /></div>)}
        </div>
        <span className="sr-only">Wird geladen</span>
      </div>
    )
  }
  if (load.kind === 'unreachable') return <Alert detail={load.detail} checkedAt={load.checkedAt} />

  const { checkedAt, series } = load.report
  return (
    <div className="sys">
      <div className="card sys-main">
        <div className="figs" role="group" aria-label="Messwert für die Kurve wählen">
          {KEYS.map((k) => {
            const { value, at } = latest(series[k], checkedAt)
            return (
              <button type="button" className="metric" key={k} aria-pressed={shown === k} onClick={() => setShown(k)}>
                <span className="k">{METRIC[k]}</span>
                <b className="v">{value == null ? 'Unbekannt' : metricText(k, value)}</b>
                <span className="at">{at == null ? 'keine Daten' : `${value == null ? 'zuletzt' : 'Stand'} ${clock(new Date(at * 1000).toISOString())}`}</span>
              </button>
            )
          })}
        </div>
        <h2 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 500, display: 'flex', justifyContent: 'space-between' }}>
          <span>{METRIC[shown]} · 24 h</span>
          <span className="mono" style={{ fontWeight: 400, fontSize: 12, color: 'var(--text-3)' }}>Prometheus</span>
        </h2>
        <Chart name={METRIC[shown]} metric={shown} points={series[shown]} checkedAt={checkedAt} />
      </div>
    </div>
  )
}
