import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { latencyText, handoffText, dayLanes, daysUntilFull, loadFilesystems, steadyTrend, metricReference, metricStats, chartTime, ageText, bucketClass, countBy, dayLabel, duration, groupStacks, hostOf, latest, loadChecks, loadContainers, loadHistory, loadOverview, loadSystem, metricText, overviewCounts, pct, segments, sinceText, stackOf, verdictText } from './load'
import { Readout } from './state'
import { ChecksView } from './ChecksView'
import { ContainersView } from './ContainersView'
import { OverviewView } from './OverviewView'
import { SystemView } from './SystemView'
import type { AlertState, ChecksReport, ContainerReport, ContainerState, HistoryBucket, Load, OverviewReport, OverviewSource, SystemReport } from './types'

const respond = (status: number, body: unknown) =>
  (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as typeof fetch
const fail = (async () => {
  throw new TypeError('fetch failed')
}) as typeof fetch

const checksReport: ChecksReport = {
  checkedAt: '2026-11-23T10:00:00Z',
  checks: [
    { id: 3, name: 'Shop', url: 'https://shop.example.org/health', state: 'DOWN', label: 'Ausgefallen', since: '2026-11-23T09:41:00Z', lastCheckedAt: '2026-11-23T09:59:30Z', lastStatusCode: 525, lastLatencyMs: 92, lastError: 'HTTP 525 (erwartet 200-399)', uptime24h: 0.0, uptime30d: 61.3 },
    { id: 4, name: 'API', url: 'https://api.example.org/health', state: 'UP', label: 'Erreichbar', since: '2026-11-22T10:00:00Z', lastCheckedAt: '2026-11-23T09:59:40Z', lastStatusCode: 200, lastLatencyMs: 41, lastError: null, uptime24h: 99.9, uptime30d: 100.0 },
  ],
}
const containersReport: ContainerReport = {
  checkedAt: '2026-11-22T20:00:00Z',
  containers: [
    { name: 'api', image: 'app:1', state: 'DEGRADED', label: 'Gestört', detail: 'Health-Check schlägt fehl', stack: 'billing' },
    { name: 'web', image: 'nginx', state: 'RUNNING', label: 'Läuft', detail: 'Kein Health-Check definiert', stack: 'web' },
  ],
}
const buckets = (n: number): HistoryBucket[] =>
  Array.from({ length: n }, (_, i) => ({ start: `2026-11-22T${String(i % 24).padStart(2, '0')}:00:00Z`, total: i === 1 ? 0 : 30, failed: i === 2 ? 30 : 0, avgLatencyMs: i === 1 ? null : 81 }))

describe('loadContainers', () => {
  it('returns the report on 200', async () => {
    expect((await loadContainers(respond(200, { checkedAt: 'x', containers: [] }))).kind).toBe('ok')
  })
  it('503 problem detail is unreachable, never an empty ok list', async () => {
    const load = await loadContainers(respond(503, { title: 'Nicht erreichbar', detail: 'refused', checkedAt: '2026-11-22T20:00:00Z' }))
    expect(load).toMatchObject({ kind: 'unreachable', detail: 'refused' })
  })
  it('non-JSON answer is unreachable', async () => {
    expect((await loadContainers(respond(200, '<html>'))).kind).toBe('unreachable')
  })
  it('network error is unreachable', async () => {
    expect(await loadContainers(fail)).toMatchObject({ kind: 'unreachable', detail: 'Backend nicht erreichbar' })
  })
})

describe('loadChecks', () => {
  it('returns the report on 200', async () => {
    expect(await loadChecks(respond(200, checksReport))).toMatchObject({ kind: 'ok' })
  })
  it('503 detail becomes unreachable', async () => {
    expect(await loadChecks(respond(503, { detail: 'keine Verbindung zu Postgres' })))
      .toMatchObject({ kind: 'unreachable', detail: 'keine Verbindung zu Postgres' })
  })
  it('500 is unreachable with the status text', async () => {
    expect(await loadChecks(respond(500, 'boom'))).toMatchObject({ kind: 'unreachable', detail: 'API antwortet mit 500' })
  })
  it('a 200 without a checks array is unreachable', async () => {
    expect((await loadChecks(respond(200, { foo: 1 }))).kind).toBe('unreachable')
  })
  it('non-JSON is unreachable', async () => {
    expect((await loadChecks(respond(200, '<html>'))).kind).toBe('unreachable')
  })
  it('network error is unreachable', async () => {
    expect(await loadChecks(fail)).toMatchObject({ kind: 'unreachable', detail: 'Backend nicht erreichbar' })
  })
})

describe('loadHistory', () => {
  it('returns the buckets on 200', async () => {
    const b = await loadHistory(3, respond(200, { checkId: 3, from: 'a', to: 'b', buckets: buckets(48) }))
    expect(b).toHaveLength(48)
  })
  it('404 is null, not a broken page state', async () => {
    expect(await loadHistory(9, respond(404, { detail: 'nope' }))).toBeNull()
  })
  it('non-JSON is null and network error is null', async () => {
    expect(await loadHistory(3, respond(200, '<html>'))).toBeNull()
    expect(await loadHistory(3, fail)).toBeNull()
  })
})

describe('bucketClass', () => {
  it('maps a bucket to its bar colour', () => {
    expect(bucketClass({ start: 'a', total: 0, failed: 0, avgLatencyMs: null })).toBe('strip-empty')
    expect(bucketClass({ start: 'a', total: 30, failed: 30, avgLatencyMs: 5 })).toBe('strip-bad')
    expect(bucketClass({ start: 'a', total: 30, failed: 0, avgLatencyMs: 5 })).toBe('strip-ok')
  })
})

describe('countBy', () => {
  it('counts per label in urgency order', () => {
    const items = [{ label: 'Erreichbar' }, { label: 'Ausgefallen' }, { label: 'Erreichbar' }]
    expect(countBy(items, ['Ausgefallen', 'Erreichbar'])).toEqual([['Ausgefallen', 1], ['Erreichbar', 2]])
  })
  it('puts unknown labels last', () => {
    expect(countBy([{ label: 'Neu' }, { label: 'Ausgefallen' }], ['Ausgefallen'])[1]).toEqual(['Neu', 1])
  })
})

describe('formatting helpers', () => {
  it('formats percentages with one decimal or a dash', () => {
    expect(pct(61.3)).toBe('61,3 %')
    expect(pct(0)).toBe('0,0 %')
    expect(pct(null)).toBe('—')
  })
  it('extracts the host and survives a broken URL', () => {
    expect(hostOf('https://shop.example.org/health')).toBe('shop.example.org')
    expect(hostOf('nope')).toBe('nope')
  })
  it('shows a date for a state that began before today', () => {
    expect(sinceText('2026-11-22T09:41:00Z', new Date('2026-11-23T10:00:00Z'))).toContain('22.11.')
  })
})

describe('Readout', () => {
  it('shows no counts without a report — never an "all fine" row', () => {
    expect(renderToStaticMarkup(createElement(Readout, { counts: null, checkedAt: null }))).toBe('')
  })
  it('shows the counts and the check time', () => {
    const html = renderToStaticMarkup(createElement(Readout, { counts: countBy(checksReport.checks, ['Ausgefallen', 'Erreichbar']), checkedAt: checksReport.checkedAt }))
    expect(html).toContain('Ausgefallen')
    expect(html).toContain('geprüft')
  })
})

describe('ChecksView', () => {
  it('renders the label, host and 48-bar strip', () => {
    const html = renderToStaticMarkup(createElement(ChecksView, { load: { kind: 'ok', report: checksReport }, history: { 3: buckets(48) } }))
    expect(html).toContain('Ausgefallen')
    expect(html).toContain('shop.example.org')
    expect(html.split('class="tick ').length - 1).toBe(48)
  })
  it('loading shows skeleton rows, not "Lade …"', () => {
    const html = renderToStaticMarkup(createElement(ChecksView, { load: { kind: 'loading' } as Load<ChecksReport>, history: {} }))
    expect(html).toContain('skel')
    expect(html).not.toContain('Lade')
  })
  it('empty is explicit', () => {
    const html = renderToStaticMarkup(createElement(ChecksView, { load: { kind: 'ok', report: { checkedAt: 'x', checks: [] } }, history: {} }))
    expect(html).toContain('Keine Dienste konfiguriert')
  })
  it('a failed API is an alert, not an all-fine state', () => {
    const html = renderToStaticMarkup(createElement(ChecksView, { load: { kind: 'unreachable', detail: 'refused', checkedAt: '2026-11-23T10:00:00Z' }, history: {} }))
    expect(html).toContain('role="alert"')
    expect(html).toContain('refused')
    expect(html).not.toContain('Erreichbar')
  })
})

describe('ContainersView', () => {
  it('shows the German label per container', () => {
    const html = renderToStaticMarkup(createElement(ContainersView, { load: { kind: 'ok', report: containersReport } }))
    expect(html).toContain('Gestört')
    expect(html).toContain('Läuft')
  })
  it('empty is explicit', () => {
    const html = renderToStaticMarkup(createElement(ContainersView, { load: { kind: 'ok', report: { checkedAt: 'x', containers: [] } } }))
    expect(html).toContain('Keine Container')
  })
})

const overviewReport: OverviewReport = {
  checkedAt: '2026-11-28T07:12:04Z',
  status: 'PROBLEM',
  counts: { problem: 1, uncertain: 0, ok: 11, stopped: 2, paused: 1 },
  incidents: [
    { kind: 'CHECK', severity: 'PROBLEM', name: 'api.example.org', state: 'DOWN', label: 'Ausgefallen', since: '2026-11-28T07:08:31Z', detail: 'HTTP 503 (erwartet 200-399)', checkId: 7 },
  ],
  sources: [
    { name: 'checks', state: 'OK', label: 'Aktuell', lastSeenAt: '2026-11-28T07:11:58Z' },
    { name: 'containers', state: 'OK', label: 'Aktuell', lastSeenAt: '2026-11-28T07:12:04Z' },
    { name: 'heartbeat', state: 'NOT_CONFIGURED', label: 'Nicht eingerichtet', lastSeenAt: null },
  ],
  recentOutages: [
    { checkId: 3, name: 'shop.example.org', start: '2026-11-27T04:33:54Z', end: '2026-11-27T04:35:55Z', durationSeconds: 121, failures: 2 },
  ],
}
const calmReport: OverviewReport = {
  ...overviewReport,
  status: 'CALM',
  counts: { problem: 0, uncertain: 0, ok: 12, stopped: 2, paused: 1 },
  incidents: [],
  recentOutages: [],
}

describe('loadOverview', () => {
  it('returns the report on 200', async () => {
    expect(await loadOverview(respond(200, overviewReport))).toMatchObject({ kind: 'ok' })
  })
  it('500 is unreachable with the status text', async () => {
    expect(await loadOverview(respond(500, 'boom'))).toMatchObject({ kind: 'unreachable', detail: 'API antwortet mit 500' })
  })
  it('a 200 without status or incidents is unreachable', async () => {
    expect((await loadOverview(respond(200, { foo: 1 }))).kind).toBe('unreachable')
  })
  it('non-JSON is unreachable', async () => {
    expect((await loadOverview(respond(200, '<html>'))).kind).toBe('unreachable')
  })
  it('network error is unreachable', async () => {
    expect(await loadOverview(fail)).toMatchObject({ kind: 'unreachable', detail: 'Backend nicht erreichbar' })
  })
})

describe('duration', () => {
  it('reads seconds, minutes, hours and days', () => {
    expect(duration(45)).toBe('45 s')
    expect(duration(121)).toBe('2 min')
    expect(duration(3600)).toBe('1 h 0 min')
    expect(duration(90_000)).toBe('1 T 1 h')
  })
})

describe('verdictText', () => {
  it('names the problem count, the uncertain count, or the calm state', () => {
    expect(verdictText('PROBLEM', overviewReport.counts)).toBe('Braucht dich: 1')
    expect(verdictText('UNCERTAIN', { problem: 0, uncertain: 2, ok: 8, stopped: 0, paused: 0 })).toBe('Unklar: 2')
    expect(verdictText('CALM', calmReport.counts)).toBe('Nichts gestört')
  })
})

describe('overviewCounts', () => {
  it('maps the report counts and never claims a problem in a calm state', () => {
    expect(overviewCounts(overviewReport.counts)).toEqual([['Gestört', 1], ['Nicht erreichbar', 0], ['Läuft', 11]])
    expect(overviewCounts(calmReport.counts)).toEqual([['Gestört', 0], ['Nicht erreichbar', 0], ['Läuft', 12]])
  })
  it('feeds a calm readout that shows no problem', () => {
    const html = renderToStaticMarkup(createElement(Readout, { counts: overviewCounts(calmReport.counts), checkedAt: calmReport.checkedAt }))
    expect(html).toContain('Gestört')
    expect(html).toContain('12')
  })
})

describe('stackOf / groupStacks', () => {
  const c = (name: string, label: string, stack: string | null = null, state: ContainerState = 'RUNNING') =>
    ({ name, image: 'img', state, label, detail: '', stack })
  it('trusts the Compose label over the name', () => {
    expect(stackOf(c('honcho-api-1', 'Läuft', 'honcho'))).toBe('honcho')
    expect(stackOf(c('honcho-redis-1', 'Läuft', 'honcho'))).toBe('honcho')
  })
  it('falls back to the name suffix only without a label', () => {
    expect(stackOf(c('edge-proxy-1', 'Läuft'))).toBe('edge-proxy')
    expect(stackOf(c('freecontainer', 'Läuft'))).toBeNull()
  })
  it('keeps one labelled project together instead of one group per service', () => {
    const groups = groupStacks([
      c('honcho-api-1', 'Läuft', 'honcho'),
      c('honcho-redis-1', 'Läuft', 'honcho'),
      c('honcho-db-1', 'Gestört', 'honcho', 'DEGRADED'),
      c('manual', 'Läuft'),
    ])
    expect(groups.map((g) => g.stack)).toEqual(['honcho', 'Ohne Stack'])
    expect(groups[0].items).toHaveLength(3)
  })
  it('sorts a switched-off stack last, never above the running ones', () => {
    const groups = groupStacks([
      c('idle-1', 'Gestoppt', 'idle', 'STOPPED'),
      c('live-1', 'Läuft', 'live'),
      c('broken-1', 'Gestört', 'broken', 'DEGRADED'),
    ])
    expect(groups.map((g) => g.stack)).toEqual(['broken', 'live', 'idle'])
  })
})

describe('ageText', () => {
  it('reads a source age against the report time, never against the client clock', () => {
    expect(ageText('2026-11-28T07:12:04Z', '2026-11-28T07:12:04Z')).toBe('jetzt')
    expect(ageText('2026-11-28T07:11:56Z', '2026-11-28T07:12:04Z')).toBe('vor 8 s')
    expect(ageText('2026-11-28T07:07:04Z', '2026-11-28T07:12:04Z')).toBe('vor 5 min')
    expect(ageText(null, '2026-11-28T07:12:04Z')).toBeNull()
  })
})

describe('dayLabel', () => {
  const now = new Date('2026-12-12T08:00:00Z')
  it('names today and yesterday, dates anything older', () => {
    expect(dayLabel('2026-12-12T01:18:00Z', now)).toBe('Heute')
    expect(dayLabel('2026-12-11T22:55:00Z', now)).toBe('Gestern')
    expect(dayLabel('2026-12-09T19:38:00Z', now)).toMatch(/^\w+, \d{2}\.\d{2}/)
  })
})

describe('OverviewView', () => {
  it('raises a problem incident with its label, detail, duration and link to Dienste', () => {
    const html = renderToStaticMarkup(createElement(OverviewView, { load: { kind: 'ok', report: overviewReport }, onShowDienste: () => {} }))
    expect(html).toContain('1 Vorfall braucht dich')
    expect(html).toContain('api.example.org')
    expect(html).toContain('Ausgefallen')
    expect(html).toContain('3 min')
    expect(html).toContain('HTTP 503')
    expect(html).toContain('Zum Dienst')
  })
  it('stays quiet but still names the seven quiet days', () => {
    const html = renderToStaticMarkup(createElement(OverviewView, { load: { kind: 'ok', report: calmReport }, onShowDienste: () => {} }))
    expect(html).toContain('Ruhige Schicht')
    expect(html).toContain('Keine Unterbrechung über der Alarmschwelle')
    expect(html).not.toContain('Vorfall braucht dich')
  })
  it('shows the recent outages of the last seven days', () => {
    const html = renderToStaticMarkup(createElement(OverviewView, { load: { kind: 'ok', report: overviewReport }, onShowDienste: () => {} }))
    expect(html).toContain('Sieben Tage')
    expect(html).toContain('shop.example.org')
    expect(html).toContain('2 min')
  })
  it('shows an unreachable source without relying on colour', () => {
    const source: OverviewSource = { name: 'containers', state: 'UNREACHABLE', label: 'Nicht erreichbar', lastSeenAt: null }
    const report: OverviewReport = { ...overviewReport, sources: [source] }
    const html = renderToStaticMarkup(createElement(OverviewView, { load: { kind: 'ok', report }, onShowDienste: () => {} }))
    expect(html).toContain('Docker')
    expect(html).toContain('Nicht erreichbar')
  })
  it('a failed API is an alert, not an all-fine state', () => {
    const html = renderToStaticMarkup(createElement(OverviewView, { load: { kind: 'unreachable', detail: 'refused', checkedAt: '2026-11-28T07:12:04Z' }, onShowDienste: () => {} }))
    expect(html).toContain('role="alert"')
    expect(html).not.toContain('Ruhige Schicht')
  })
})

// synthetic 24 h at a 5 min step, ending at the report time
const sysAt = '2026-11-30T12:00:00Z'
const sysEnd = Date.parse(sysAt) / 1000
const run = (n: number, v: (i: number) => number, endOffset = 0): [number, number][] =>
  Array.from({ length: n }, (_, i) => [sysEnd - endOffset - (n - 1 - i) * 300, v(i)])
const systemReport: SystemReport = {
  checkedAt: sysAt,
  series: {
    diskFreeBytes: run(288, () => 12_300_000_000),
    memoryAvailableBytes: run(288, (i) => 2_000_000_000 + i * 1_000_000),
    cpuPercent: run(288, (i) => (i % 10) * 3.5),
    load1: run(288, () => 0.42),
    swapUsedPercent: run(288, () => 68.5),
    cpuStealPercent: run(288, () => 7.7),
  },
}

describe('system ranges and host context', () => {
  it('requests the selected window and keeps the default endpoint compatible', async () => {
    const paths: string[] = []
    const fetcher = (async (path) => { paths.push(String(path)); return respond(200, systemReport)('') }) as typeof fetch
    await loadSystem(fetcher)
    await loadSystem(fetcher, '7d')
    expect(paths).toEqual(['/api/system', '/api/system?range=7d'])
  })
  it('rejects malformed points, invalid times and invalid host numbers', async () => {
    for (const report of [
      { ...systemReport, checkedAt: 'bad' },
      { ...systemReport, series: { ...systemReport.series, cpuPercent: [[sysEnd, 'oops']] } },
      { ...systemReport, host: { cpuCores: -1 } },
    ]) expect((await loadSystem(respond(200, report))).kind).toBe('unreachable')
  })
  it('computes min, mean and max only from available samples', () => {
    expect(metricStats([[1, 2], [2, 8], [9, 5]])).toEqual({ min: 2, mean: 5, max: 8 })
    expect(metricStats([])).toBeNull()
  })
  it('uses measured capacity and never invents a missing reference', () => {
    expect(metricReference('diskFreeBytes', 2e9, { diskTotalBytes: 10e9 })).toBe('von 10,0 GB · 80,0 % belegt')
    expect(metricReference('load1', 0.4, { cpuCores: 2 })).toBe('bei 2 Kernen')
    expect(metricReference('memoryAvailableBytes', 2e9)).toBe('Gesamt unbekannt')
    expect(metricReference('diskFreeBytes', null, { diskTotalBytes: 10e9 })).not.toContain('%')
    expect(metricReference('swapUsedPercent', 0, { swapTotalBytes: 0 })).toBe('Kein Swap eingerichtet')
  })
  it('includes dates in multi-day chart readings', () => {
    expect(chartTime(sysEnd, '7d')).toContain('30.11.')
    expect(chartTime(sysEnd, '1h')).not.toContain('30.11.')
  })
  it('renders host data and visible statistics without decorative gauges', () => {
    const html = renderToStaticMarkup(createElement(SystemView, { load: { kind: 'ok', report: { ...systemReport, host: { cpuCores: 2, diskTotalBytes: 100e9, networkRxBytesPerSecond: 0 } } } }))
    expect(html).toContain('CPU-Steal')
    expect(html).toContain('bei 2 Kernen')
    expect(html).toContain('100,0 GB')
    expect(html).toContain('Empfang')
    expect(html).toContain('0,00 MB/s')
    expect(html).toContain('Mittel')
    expect(html).toContain('Zeitraum')
  })
})

describe('loadSystem', () => {
  it('returns the report on 200', async () => {
    expect(await loadSystem(respond(200, systemReport))).toMatchObject({ kind: 'ok' })
  })
  it('empty series are still a report', async () => {
    const empty = { checkedAt: sysAt, series: { diskFreeBytes: [], memoryAvailableBytes: [], cpuPercent: [], load1: [] } }
    expect((await loadSystem(respond(200, empty))).kind).toBe('ok')
  })
  it('503 is unreachable with its detail', async () => {
    expect(await loadSystem(respond(503, { detail: 'Metrikquelle nicht erreichbar' })))
      .toMatchObject({ kind: 'unreachable', detail: 'Metrikquelle nicht erreichbar' })
  })
  it('a 200 with a missing series is unreachable, not a half chart', async () => {
    const { load1: _, ...partial } = systemReport.series
    expect((await loadSystem(respond(200, { checkedAt: sysAt, series: partial }))).kind).toBe('unreachable')
  })
  it('non-JSON and network error are unreachable', async () => {
    expect((await loadSystem(respond(200, '<html>'))).kind).toBe('unreachable')
    expect((await loadSystem(fail)).kind).toBe('unreachable')
  })
})

describe('latest', () => {
  it('is the last value while it is at most ten minutes old', () => {
    expect(latest(run(3, (i) => i), sysAt)).toEqual({ value: 2, at: sysEnd })
    expect(latest(run(3, (i) => i, 600), sysAt).value).toBe(2)
  })
  it('is unknown past ten minutes but keeps the time of the last point', () => {
    expect(latest(run(3, (i) => i, 601), sysAt)).toEqual({ value: null, at: sysEnd - 601 })
  })
  it('is unknown without any point', () => {
    expect(latest([], sysAt)).toEqual({ value: null, at: null })
  })
})

describe('segments', () => {
  it('keeps a 5 min step joined and splits a gap over ten minutes', () => {
    const pts: [number, number][] = [[0, 1], [300, 1], [900, 1], [1501, 1], [1800, 1]]
    expect(segments(pts).map((r) => r.length)).toEqual([3, 2])
    expect(segments([])).toEqual([])
  })
})

describe('metricText', () => {
  it('reads bytes as GB, CPU as percent and load as a plain number', () => {
    expect(metricText('diskFreeBytes', 12_300_000_000)).toBe('12,3 GB')
    expect(metricText('cpuPercent', 7.25)).toMatch(/^7,[23] %$/)
    expect(metricText('load1', 0.42)).toBe('0,42')
  })
})

describe('Alarme im Schichtbuch', () => {
  const alert = (name: string, severity: 'PROBLEM' | 'UNCERTAIN', detail: string) => ({
    kind: 'ALERT' as const, severity,
    name, state: (severity === 'PROBLEM' ? 'CRITICAL' : 'WARNING') as AlertState,
    label: severity === 'PROBLEM' ? 'Kritischer Alarm' : 'Alarm',
    since: '2026-11-28T06:12:04Z', detail, checkId: null,
  })
  it('a firing alert reads as an incident with its rule name and summary', () => {
    const report = {
      ...overviewReport, status: 'PROBLEM' as const,
      counts: { ...overviewReport.counts, problem: 1, uncertain: 0 },
      incidents: [alert('AgentContainerDown', 'PROBLEM', 'Agent-Container laeuft nicht.')],
    }
    const html = renderToStaticMarkup(createElement(OverviewView, { load: { kind: 'ok', report }, onShowDienste: () => {} }))
    expect(html).toContain('AgentContainerDown')
    expect(html).toContain('Agent-Container laeuft nicht.')
    expect(html).toContain('Kritischer Alarm')
  })
  it('names the alert source in German, never the raw key', () => {
    const report = { ...overviewReport, sources: [...overviewReport.sources,
      { name: 'alerts' as const, state: 'OK' as const, label: 'Aktuell', lastSeenAt: '2026-11-28T07:12:04Z' }] }
    const html = renderToStaticMarkup(createElement(OverviewView, { load: { kind: 'ok', report }, onShowDienste: () => {} }))
    expect(html).toContain('Prometheus-Alarme')
  })
})

describe('SystemView', () => {
  it('shows four readings and one labelled 24 h line', () => {
    const html = renderToStaticMarkup(createElement(SystemView, { load: { kind: 'ok', report: systemReport } }))
    expect(html).toContain('Disk frei (/)')
    expect(html).toContain('12,3 GB')
    expect(html).toContain('0,42')
    // fresh tiles carry no time of their own: the toolbar already names the query time
    expect(html).not.toContain('class="at"')
    // uPlot draws on a canvas in the browser; the caption is what a screen reader gets, so it must stay exact
    expect(html).toContain('CPU belegt, letzte 24 Stunden: tiefster Wert 0,0 %, höchster 31,5 %')
    expect(html).toContain('sr-only')
  })
  it('a stale or empty series reads Unbekannt, never a last good number', () => {
    const report = { ...systemReport, series: { ...systemReport.series, load1: run(10, () => 9.99, 3600), cpuPercent: [] } }
    const html = renderToStaticMarkup(createElement(SystemView, { load: { kind: 'ok', report } }))
    expect(html.split('Unbekannt').length - 1).toBe(2)
    expect(html).not.toContain('9,99')
    expect(html).toContain('zuletzt')
    expect(html).toContain('keine Daten')
    expect(html).toContain('Keine Messwerte in den letzten 24 Stunden')
  })
  it('the canvas is hidden from screen readers, never an unlabelled graphic', () => {
    const html = renderToStaticMarkup(createElement(SystemView, { load: { kind: 'ok', report: systemReport } }))
    expect(html).toContain('aria-hidden="true"')
    expect(html).not.toContain('role="img"')
  })
  it('loading is a skeleton and a failed API is an alert', () => {
    expect(renderToStaticMarkup(createElement(SystemView, { load: { kind: 'loading' } as Load<SystemReport> }))).toContain('skel')
    const html = renderToStaticMarkup(createElement(SystemView, { load: { kind: 'unreachable', detail: 'Metrikquelle nicht erreichbar', checkedAt: sysAt } }))
    expect(html).toContain('role="alert"')
    expect(html).not.toContain('GB')
  })
})
describe('filesystems', () => {
  it('accepts unknown fields as null and rejects non-numbers', async () => {
    const ok = { checkedAt: '2026-01-01T00:00:00Z', filesystems: [{ mountpoint: '/', sizeBytes: 100, availBytes: null, inodesUsedPercent: 1, availBytesPerDay: -2 }] }
    expect((await loadFilesystems(respond(200, ok))).kind).toBe('ok')
    const bad = { ...ok, filesystems: [{ ...ok.filesystems[0], sizeBytes: 'viel' }] }
    expect((await loadFilesystems(respond(200, bad))).kind).toBe('unreachable')
    expect((await loadFilesystems(respond(503, { detail: 'weg' })))).toMatchObject({ kind: 'unreachable', detail: 'weg' })
  })

  it('calls a slope a trend only when it explains the swing', () => {
    // the real host: -84 MB/day while free space stepped between 9 and 17 GB
    expect(steadyTrend(-84e6, 7.5e9)).toBe(false)
    expect(steadyTrend(-1e9, 7e9)).toBe(true)
    expect(steadyTrend(0, 0)).toBe(true)
    expect(steadyTrend(-1e9, null)).toBe(false)
  })

  it('forecasts only a shrinking volume', () => {
    expect(daysUntilFull(100, -10)).toBe(10)
    expect(daysUntilFull(100, 0)).toBeNull()
    expect(daysUntilFull(100, 5)).toBeNull()
    expect(daysUntilFull(null, -1)).toBeNull()
  })
})
describe('dayLanes', () => {
  // local times: the lanes are local days
  const now = new Date(2026, 11, 13, 12, 0).toISOString()
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString()

  it('places an outage on its day and runs an open incident across midnight up to now', () => {
    const lanes = dayLanes([{ start: at(11, 6), end: at(11, 12) }], [{ since: at(12, 18) }], now)
    expect(lanes).toHaveLength(7)
    expect(lanes[0].segments).toEqual([{ from: 0, to: 50, open: true }])
    expect(lanes[0].open).toBe(1)
    expect(lanes[1].segments).toEqual([{ from: 75, to: 100, open: true }])
    expect(lanes[2].segments).toEqual([{ from: 25, to: 50, open: false }])
    expect(lanes[2].outages).toBe(1)
    expect(lanes[3].segments).toEqual([])
  })

  it('an unfinished outage ends at now, and one starting before the window still draws its tail', () => {
    const lanes = dayLanes([{ start: at(13, 11), end: null }, { start: at(6, 23), end: at(7, 1) }], [], now)
    expect(lanes[0].segments).toEqual([{ from: 11 / 24 * 100, to: 50, open: false }])
    expect(lanes[6].segments[0].from).toBe(0)
    expect(lanes[6].outages).toBe(0)
  })
})
describe('handoffText', () => {
  it('carries what, since when, how long and the cause, nothing empty', () => {
    const now = new Date(2026, 11, 13, 12, 24).toISOString()
    const text = handoffText({ kind: 'ALERT', severity: 'UNCERTAIN', name: 'DiskHigh', state: 'WARNING', label: 'Alarm',
      since: new Date(2026, 11, 11, 22, 40).toISOString(), detail: 'Platte über 85 % belegt.', checkId: null, mountpoint: '/' }, now)
    expect(text).toBe([
      'VPS Controller, Stand 13.12. 12:24',
      'DiskHigh: Alarm, offen seit 11.12. 22:40 (1 T 13 h)',
      'Platte über 85 % belegt.',
      'Laufwerk: /',
      'Bitte prüfen und beheben.',
    ].join('\n'))
    expect(handoffText({ kind: 'CHECK', severity: 'PROBLEM', name: 'Shop', state: 'DOWN', label: 'Ausgefallen', since: null, detail: null, checkId: 1 }, now))
      .toBe('VPS Controller, Stand 13.12. 12:24\nShop: Ausgefallen\nBitte prüfen und beheben.')
  })
})
describe('latencyText', () => {
  it('says slower only when the backend judged it so, and nothing without a probe', () => {
    expect(latencyText({ hourMs: 820, baselineMs: 110, slower: true })).toBe('Schon davor langsamer: 820 ms in der Stunde davor, sonst 110 ms')
    expect(latencyText({ hourMs: 130, baselineMs: 110, slower: false })).toBe('Davor unauffällig: 130 ms in der Stunde davor, sonst 110 ms')
    expect(latencyText({ hourMs: 130, baselineMs: null, slower: false })).toBe('Antwortzeit: 130 ms in der Stunde davor')
    expect(latencyText({ hourMs: null, baselineMs: 110, slower: false })).toBeNull()
    expect(latencyText(null)).toBeNull()
  })
})
