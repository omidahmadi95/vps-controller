import { useState } from 'react'
import { CircleHelp } from 'lucide-react'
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
const W = 600
const H = 160
const DAY = 24 * 3600

/** One 24 h line; gaps over ten minutes stay open. The text summary is the accessible reading. */
function Chart({ name, metric, points, checkedAt }: { name: string; metric: MetricKey; points: MetricPoint[]; checkedAt: string }) {
  if (points.length === 0) return <p className="empty">Keine Messwerte in den letzten 24 Stunden</p>
  const end = new Date(checkedAt).getTime() / 1000
  const values = points.map((p) => p[1])
  const top = metric === 'cpuPercent' ? 100 : Math.max(...values, 0) * 1.1 || 1
  const x = (t: number) => ((t - (end - DAY)) / DAY) * W
  const y = (v: number) => H - (v / top) * H
  const summary = `${name}, letzte 24 Stunden: tiefster Wert ${metricText(metric, Math.min(...values))}, höchster ${metricText(metric, Math.max(...values))}, letzter ${metricText(metric, values.at(-1)!)} um ${clock(new Date(points.at(-1)![0] * 1000).toISOString())}`
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={summary}>
        <line className="axis" x1="0" y1={H} x2={W} y2={H} />
        {segments(points).map((run) =>
          run.length === 1
            ? <circle key={run[0][0]} cx={x(run[0][0])} cy={y(run[0][1])} r="2" />
            : <polyline key={run[0][0]} points={run.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ')} />,
        )}
      </svg>
      <figcaption>
        <span>vor 24 h</span>
        <span>Skala bis {metricText(metric, top)}</span>
        <span>jetzt</span>
      </figcaption>
    </figure>
  )
}

export function SystemView({ load }: { load: Load<SystemReport> }) {
  const [shown, setShown] = useState<MetricKey>('cpuPercent')
  if (load.kind === 'loading') {
    return (
      <div>
        <div className="metrics" aria-hidden="true">
          {KEYS.map((k) => <div className="metric" key={k}><span className="skel" /><span className="skel" /></div>)}
        </div>
        <span className="sr-only">Wird geladen</span>
      </div>
    )
  }
  if (load.kind === 'unreachable') return <Alert detail={load.detail} checkedAt={load.checkedAt} />

  const { checkedAt, series } = load.report
  return (
    <div className="system">
      <div className="metrics" role="group" aria-label="Messwert für die Kurve wählen">
        {KEYS.map((k) => {
          const { value, at } = latest(series[k], checkedAt)
          return (
            <button type="button" className="metric" key={k} aria-pressed={shown === k} onClick={() => setShown(k)}>
              <span className="k">{METRIC[k]}</span>
              {value == null
                ? <b className="v unknown"><CircleHelp size={16} strokeWidth={1.5} aria-hidden="true" />Unbekannt</b>
                : <b className="v">{metricText(k, value)}</b>}
              <span className="at">{at == null ? 'keine Daten' : `${value == null ? 'zuletzt' : 'Stand'} ${clock(new Date(at * 1000).toISOString())}`}</span>
            </button>
          )
        })}
      </div>
      <h2 className="sec">{METRIC[shown]} · letzte 24 Stunden</h2>
      <Chart name={METRIC[shown]} metric={shown} points={series[shown]} checkedAt={checkedAt} />
    </div>
  )
}
