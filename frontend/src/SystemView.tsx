import { useState } from 'react'
import type { Load, MetricKey, SystemReport } from './types'
import { PERCENT, clock, latest, metricText } from './load'
import { Alert } from './state'
import { TimeChart } from './TimeChart'

const METRIC: Record<MetricKey, string> = {
  diskFreeBytes: 'Disk frei (/)',
  memoryAvailableBytes: 'RAM verfügbar',
  cpuPercent: 'CPU belegt',
  load1: 'Last (1 min)',
  swapUsedPercent: 'Swap belegt',
  cpuStealPercent: 'CPU gestohlen',
}
const KEYS = Object.keys(METRIC) as MetricKey[]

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
  const points = series[shown]
  // CPU is a percentage; the others are scaled to their own range with headroom.
  const top = PERCENT.includes(shown) ? 100 : Math.max(...points.map((p) => p[1]), 0) * 1.1 || 1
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
        <TimeChart name={METRIC[shown]} metric={shown} points={points} top={top} />
      </div>
    </div>
  )
}
