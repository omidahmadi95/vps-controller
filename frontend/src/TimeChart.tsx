import { useEffect, useRef } from 'react'
import uPlot from 'uplot'
import type { MetricKey, MetricPoint } from './types'
import { clock, metricText, segments } from './load'

/**
 * One time series on a canvas. uPlot owns the drawing, the cursor and the drag-zoom; we own the colours,
 * the German axis format and the text summary, because a canvas says nothing to a screen reader.
 */
export function TimeChart({ name, metric, points, top }:
{ name: string; metric: MetricKey; points: MetricPoint[]; top: number }) {
  const host = useRef<HTMLDivElement>(null)
  const plot = useRef<uPlot | null>(null)

  useEffect(() => {
    const el = host.current
    if (!el || points.length === 0) return

    // segments() already splits on stale gaps; a null between runs stops uPlot bridging them with a line.
    const xs: number[] = []
    const ys: (number | null)[] = []
    segments(points).forEach((run, i) => {
      if (i > 0) {
        xs.push(run[0][0] - 1)
        ys.push(null)
      }
      run.forEach(([t, v]) => {
        xs.push(t)
        ys.push(v)
      })
    })

    const css = getComputedStyle(document.documentElement)
    const ink = (v: string, fallback: string) => css.getPropertyValue(v).trim() || fallback
    const make = (width: number) => new uPlot({
      width,
      height: 260,
      padding: [12, 8, 0, 0],
      cursor: { y: false, points: { size: 6 } },
      legend: { live: true },
      scales: { y: { range: [0, top] } },
      series: [
        { label: 'Zeit', value: (_u, t) => (t == null ? '—' : clock(new Date(t * 1000).toISOString())) },
        {
          label: name,
          stroke: ink('--text-2', '#a3a9b8'),
          width: 1.75,
          points: { show: false },
          value: (_u, v) => (v == null ? 'keine Daten' : metricText(metric, v)),
        },
      ],
      axes: [
        {
          stroke: ink('--text-3', '#8b93a7'),
          grid: { stroke: ink('--line', 'rgba(255,255,255,.08)'), width: 1 },
          ticks: { stroke: ink('--line', 'rgba(255,255,255,.08)') },
          font: `11px ${ink('--mono', 'ui-monospace, monospace')}`,
          values: (_u, ticks) => ticks.map((t) => clock(new Date(t * 1000).toISOString()).slice(0, 5)),
        },
        {
          stroke: ink('--text-3', '#8b93a7'),
          grid: { stroke: ink('--line', 'rgba(255,255,255,.08)'), width: 1 },
          ticks: { show: false },
          font: `11px ${ink('--mono', 'ui-monospace, monospace')}`,
          size: 62,
          values: (_u, ticks) => ticks.map((v) => metricText(metric, v)),
        },
      ],
    }, [xs, ys] as uPlot.AlignedData, el)

    plot.current = make(el.clientWidth || 880)
    const ro = new ResizeObserver(([e]) => plot.current?.setSize({ width: e.contentRect.width, height: 260 }))
    ro.observe(el)
    return () => {
      ro.disconnect()
      plot.current?.destroy()
      plot.current = null
    }
  }, [points, name, metric, top])

  if (points.length === 0) return <p className="empty">Keine Messwerte in den letzten 24 Stunden</p>

  const values = points.map((p) => p[1])
  const low = Math.min(...values)
  const high = Math.max(...values)
  const summary = `${name}, letzte 24 Stunden: tiefster Wert ${metricText(metric, low)}, höchster ${metricText(metric, high)}, letzter ${metricText(metric, values.at(-1)!)} um ${clock(new Date(points.at(-1)![0] * 1000).toISOString())}`

  return (
    <figure className="plot" style={{ margin: 0 }}>
      <div ref={host} aria-hidden="true" />
      <figcaption className="sr-only">{summary}</figcaption>
      <p className="plot-hint">Zeigen liest den Wert ab, Ziehen zoomt, Doppelklick setzt zurück.</p>
    </figure>
  )
}
