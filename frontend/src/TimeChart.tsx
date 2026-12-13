import { useEffect, useRef, useState } from 'react'
import uPlot from 'uplot'
import type { MetricKey, MetricPoint, SystemRange } from './types'
import { RANGE_LABEL, RANGE_SECONDS, chartTime, latest, metricStats, metricText, segments } from './load'

const DARK_QUERY = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null

/**
 * One time series on a canvas. uPlot owns the drawing, the cursor and the drag-zoom; we own the colours,
 * the German axis format and the text summary, because a canvas says nothing to a screen reader.
 */
export function TimeChart({ name, metric, points, top, range = '24h', checkedAt }:
{ name: string; metric: MetricKey; points: MetricPoint[]; top: number; range?: SystemRange; checkedAt?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const plot = useRef<uPlot | null>(null)
  // uPlot bakes the colours into canvas pixels, so a theme switch has to rebuild the chart.
  // Guarded because this component is also rendered on the server, where matchMedia does not exist.
  const [dark, setDark] = useState(() => DARK_QUERY?.matches ?? false)

  useEffect(() => {
    if (!DARK_QUERY) return
    const onChange = (e: MediaQueryListEvent) => setDark(e.matches)
    DARK_QUERY.addEventListener('change', onChange)
    return () => DARK_QUERY.removeEventListener('change', onChange)
  }, [])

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
      padding: [12, 24, 0, 0], // room for the last time label, which centres on the right edge
      cursor: { y: false, points: { size: 6 } },
      legend: { live: true },
      scales: { y: { range: [0, top] }, ...(checkedAt ? { x: { min: Date.parse(checkedAt) / 1000 - RANGE_SECONDS[range], max: Date.parse(checkedAt) / 1000 } } : {}) },
      series: [
        {
          label: 'Zeit',
          // idx is null whenever the pointer is away, which is most of the time: fall back to the last sample
          value: (_u, t, _si, idx) => {
            const at = t ?? (idx == null ? xs.at(-1) : null)
            return at == null ? '—' : chartTime(at, range)
          },
        },
        {
          label: name,
          stroke: ink('--text-2', '#a3a9b8'),
          width: 1.75,
          points: { show: false },
          value: (_u, v, _si, idx) => {
            const val = v ?? (idx == null ? ys.at(-1) : null)
            return val == null ? 'keine Daten' : metricText(metric, val)
          },
        },
      ],
      axes: [
        {
          stroke: ink('--text-3', '#8b93a7'),
          grid: { stroke: ink('--line', 'rgba(255,255,255,.08)'), width: 1 },
          ticks: { stroke: ink('--line', 'rgba(255,255,255,.08)') },
          font: `11px ${ink('--mono', 'ui-monospace, monospace')}`,
          space: range === '7d' ? 130 : 65,
          values: (_u, ticks) => ticks.map((t) => chartTime(t, range, true)),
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
      hooks: {
        // Only a fresh last sample gets the accent marker for now.
        draw: [(u) => {
          const last = ys.length - 1
          if (ys[last] == null || (checkedAt && latest(points, checkedAt).value == null)) return
          const cx = u.valToPos(xs[last], 'x', true)
          const cy = u.valToPos(ys[last]!, 'y', true)
          const ctx = u.ctx
          ctx.save()
          ctx.fillStyle = ink('--accent', '#7aa2ff')
          ctx.translate(cx, cy)
          ctx.rotate(Math.PI / 4)
          const r = 4 * devicePixelRatio
          ctx.fillRect(-r, -r, r * 2, r * 2)
          ctx.restore()
        }],
      },
    }, [xs, ys] as uPlot.AlignedData, el)

    const chart = make(el.clientWidth || 880)
    plot.current = chart
    // A tap never moves uPlot's cursor, so on a touch screen the value could not be read at all. The overlay
    // spans the plotting area, which makes its box the right origin for the cursor coordinates.
    const readAt = (e: TouchEvent) => {
      const t = e.changedTouches[0] ?? e.touches[0]
      if (!t) return
      const box = chart.over.getBoundingClientRect()
      const at = { left: t.clientX - box.left, top: t.clientY - box.top }
      // Set it while the finger is down for immediate feedback, and again after uPlot's own touchend
      // handling — that one clears the cursor, so a single write on touchend loses the race.
      if (e.type === 'touchstart') chart.setCursor(at)
      else requestAnimationFrame(() => chart.setCursor(at))
    }
    chart.over.addEventListener('touchstart', readAt)
    chart.over.addEventListener('touchend', readAt)
    const ro = new ResizeObserver(([e]) => chart.setSize({ width: e.contentRect.width, height: 260 }))
    ro.observe(el)
    return () => {
      ro.disconnect()
      chart.over.removeEventListener('touchstart', readAt)
      chart.over.removeEventListener('touchend', readAt)
      chart.destroy()
      plot.current = null
    }
  }, [points, name, metric, top, dark, range, checkedAt])

  const period = range === '7d' ? '7 Tagen' : `${range.slice(0, -1)} Stunden`
  if (points.length === 0) return <p className="empty">{range === '1h' ? 'Keine Messwerte in der letzten Stunde' : `Keine Messwerte in den letzten ${period}`}</p>

  const values = points.map((p) => p[1])
  const low = Math.min(...values)
  const high = Math.max(...values)
  const stats = metricStats(points)!
  const summary = `${name}, letzte ${range === '7d' ? '7 Tage' : range === '1h' ? 'Stunde' : `${range.slice(0, -1)} Stunden`}: tiefster Wert ${metricText(metric, low)}, höchster ${metricText(metric, high)}, letzter ${metricText(metric, values.at(-1)!)} um ${chartTime(points.at(-1)![0], range)}`

  return (
    <figure className="plot">
      <div ref={host} aria-hidden="true" />
      <figcaption className="sr-only">{summary}</figcaption>
      <dl className="sys-stats" aria-label={`Statistik · ${RANGE_LABEL[range]} · verfügbare Messwerte`}>
        <div><dt>Min</dt><dd>{metricText(metric, stats.min)}</dd></div>
        <div><dt>Mittel</dt><dd>{metricText(metric, stats.mean)}</dd></div>
        <div><dt>Max</dt><dd>{metricText(metric, stats.max)}</dd></div>
      </dl>
      <p className="plot-hint">
        <span className="only-pointer">Zeigen liest den Wert ab, Ziehen zoomt, Doppelklick setzt zurück.</span>
        <span className="only-touch">Tippen liest den Wert an dieser Stelle ab.</span>
      </p>
    </figure>
  )
}