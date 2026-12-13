import type { OutageCause, CheckHistory, DirectoryReport, DockerDiskReport, DriftReport, FilesystemReport, ChecksReport, ContainerReport, ContainerView, HistoryBucket, HostSnapshot, Load, MetricKey, MetricPoint, OverviewCounts, OverviewReport, OverviewStatus, SystemRange, SystemReport } from './types'

/** Any answer that is not the expected report counts as unreachable — never a silent empty list. */
async function loadReport<T>(
  path: string,
  valid: (body: Record<string, unknown>) => boolean,
  fetchFn: typeof fetch,
): Promise<Load<T>> {
  const now = new Date().toISOString()
  try {
    const res = await fetchFn(path)
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null
    if (res.ok && body && valid(body)) return { kind: 'ok', report: body as unknown as T }
    return {
      kind: 'unreachable',
      detail: typeof body?.detail === 'string' ? body.detail : `API antwortet mit ${res.status}`,
      checkedAt: typeof body?.checkedAt === 'string' ? body.checkedAt : now,
    }
  } catch {
    return { kind: 'unreachable', detail: 'Backend nicht erreichbar', checkedAt: now }
  }
}

export const loadContainers = (fetchFn: typeof fetch = fetch): Promise<Load<ContainerReport>> =>
  loadReport('/api/containers', (b) => Array.isArray(b.containers), fetchFn)

export const loadChecks = (fetchFn: typeof fetch = fetch): Promise<Load<ChecksReport>> =>
  loadReport('/api/checks', (b) => Array.isArray(b.checks), fetchFn)

export const loadOverview = (fetchFn: typeof fetch = fetch): Promise<Load<OverviewReport>> =>
  loadReport('/api/overview', (b) => typeof b.status === 'string' && Array.isArray(b.incidents), fetchFn)

const METRICS: MetricKey[] = ['diskFreeBytes', 'memoryAvailableBytes', 'cpuPercent', 'load1']

export const RANGE_LABEL: Record<SystemRange, string> = { '1h': '1 h', '6h': '6 h', '24h': '24 h', '7d': '7 Tage' }
export const RANGE_SECONDS: Record<SystemRange, number> = { '1h': 3600, '6h': 21600, '24h': 86400, '7d': 604800 }

export const loadSystem = async (fetchFn: typeof fetch = fetch, range?: SystemRange): Promise<Load<SystemReport>> => {
  const result = await loadReport<SystemReport>(`/api/system${range ? `?range=${range}` : ''}`, (b) => {
    const series = b.series as Record<string, unknown> | null | undefined
    const host = b.host
    return typeof b.checkedAt === 'string' && Number.isFinite(Date.parse(b.checkedAt)) && !!series
      && METRICS.every((k) => Array.isArray(series[k]))
      && [...METRICS, 'swapUsedPercent', 'cpuStealPercent'].every((k) => series[k] === undefined || (Array.isArray(series[k])
        && series[k].every((p, i, all) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0)
          && (i === 0 || p[0] > all[i - 1][0]))))
      && (host == null || (typeof host === 'object' && !Array.isArray(host)
        && Object.values(host).every((v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0))))
  }, fetchFn)
  if (result.kind === 'ok') {
    result.report.series.swapUsedPercent ??= []
    result.report.series.cpuStealPercent ??= []
  }
  return result
}

const finiteOrNull = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v))

export const loadFilesystems = (fetchFn: typeof fetch = fetch): Promise<Load<FilesystemReport>> =>
  loadReport<FilesystemReport>('/api/filesystems', (b) => typeof b.checkedAt === 'string' && Array.isArray(b.filesystems)
    && b.filesystems.every((f) => !!f && typeof f.mountpoint === 'string'
      && ['sizeBytes', 'availBytes', 'inodesUsedPercent', 'availBytesPerDay'].every((k) => finiteOrNull(f[k]))
      && (f.availSwingBytes === undefined || finiteOrNull(f.availSwingBytes))), fetchFn)

const isItem = (i: unknown) => !!i && typeof (i as Record<string, unknown>).name === 'string'
  && typeof (i as Record<string, unknown>).sizeBytes === 'number' && typeof (i as Record<string, unknown>).users === 'number'

export const loadDirectories = (path: string | null, fetchFn: typeof fetch = fetch): Promise<Load<DirectoryReport>> =>
  loadReport<DirectoryReport>(`/api/directories${path ? `?${new URLSearchParams({ path })}` : ''}`,
    (b) => typeof b.path === 'string' && typeof b.root === 'string' && typeof b.bytes === 'number'
      && typeof b.restBytes === 'number' && Array.isArray(b.children)
      && b.children.every((c) => !!c && typeof c.path === 'string' && typeof c.name === 'string' && typeof c.bytes === 'number'),
    fetchFn)

export const loadDockerDisk = (fetchFn: typeof fetch = fetch): Promise<Load<DockerDiskReport>> =>
  loadReport<DockerDiskReport>('/api/docker-disk', (b) => typeof b.measuredAt === 'string' && Array.isArray(b.kinds)
    && b.kinds.every((k) => !!k && typeof k.key === 'string'
      && ['count', 'active', 'sizeBytes', 'reclaimableBytes'].every((f) => finiteOrNull(k[f])))
    && Array.isArray(b.images) && b.images.every(isItem) && Array.isArray(b.volumes) && b.volumes.every(isItem), fetchFn)

/**
 * A 7-day slope is a forecast only when it explains the movement: if free space swung far more than the line
 * moved (cleanups, image loads), the series is steps, and a date derived from it would be invented.
 */
export function steadyTrend(perDay: number | null, swing: number | null | undefined): boolean {
  return perDay != null && swing != null && Math.abs(perDay) * 7 >= swing / 2
}

const VERDICTS = ['MISSING', 'UNEXPECTED', 'RULE_MISMATCH', 'STALE_RULE', 'ONLY_IN_RULE', 'OK']

export const loadDrift = (fetchFn: typeof fetch = fetch): Promise<Load<DriftReport>> =>
  loadReport<DriftReport>('/api/drift', (b) => typeof b.checkedAt === 'string' && Array.isArray(b.items)
    && ['OK', 'UNAVAILABLE', 'NOT_CONFIGURED'].includes(b.ruleSource as string)
    && b.items.every((i) => !!i && typeof i.container === 'string' && typeof i.label === 'string'
      && typeof i.stateLabel === 'string' && VERDICTS.includes(i.verdict)), fetchFn)

/** Days until a volume is full at the 7-day trend; null when it is not filling or the trend is unknown. */
export function daysUntilFull(availBytes: number | null, perDay: number | null): number | null {
  return availBytes == null || perDay == null || perDay >= 0 ? null : availBytes / -perDay
}

export function metricStats(points: MetricPoint[]) {
  if (!points.length) return null
  const values = points.map((p) => p[1])
  return { min: Math.min(...values), mean: values.reduce((sum, v) => sum + v, 0) / values.length, max: Math.max(...values) }
}

export function chartTime(at: number, range: SystemRange, axis = false): string {
  const date = new Date(at * 1000)
  if (range === '7d') return date.toLocaleString('de-CH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  const time = clock(date.toISOString())
  return axis ? time.slice(0, 5) : time
}

export function metricReference(key: MetricKey, value: number | null, host?: Partial<HostSnapshot> | null): string {
  if (key === 'load1' || key === 'cpuPercent') return host?.cpuCores ? `bei ${host.cpuCores} Kernen` : 'Kernzahl unbekannt'
  if (key === 'cpuStealPercent') return 'Anteil CPU-Zeit beim Hypervisor'
  const total = key === 'diskFreeBytes' ? host?.diskTotalBytes : key === 'memoryAvailableBytes' ? host?.memoryTotalBytes : host?.swapTotalBytes
  if (total == null) return 'Gesamt unbekannt'
  if (key === 'swapUsedPercent' && total === 0) return 'Kein Swap eingerichtet'
  const reference = `von ${metricText('diskFreeBytes', total)}`
  if (value == null || total <= 0) return reference
  if (key === 'swapUsedPercent') return `${metricText('diskFreeBytes', total * value / 100)} ${reference}`
  // A snapshot and a range sample may differ; inconsistent capacities must not imply a measured share.
  return value <= total ? `${reference} · ${pct((1 - value / total) * 100)} belegt` : reference
}

/** A point older than this is not "now", and a step wider than this is a gap, never a bridged line. */
export const STALE_SECONDS = 600

/** Last value, or null when there is none or it is older than ten minutes before the report time. */
export function latest(points: MetricPoint[], checkedAt: string): { value: number | null; at: number | null } {
  const last = points.at(-1)
  if (!last) return { value: null, at: null }
  return { value: new Date(checkedAt).getTime() / 1000 - last[0] > STALE_SECONDS ? null : last[1], at: last[0] }
}

/** Points split into line runs wherever two samples are more than ten minutes apart. */
export function segments(points: MetricPoint[]): MetricPoint[][] {
  const runs: MetricPoint[][] = []
  points.forEach((p, i) => {
    if (i === 0 || p[0] - points[i - 1][0] > STALE_SECONDS) runs.push([p])
    else runs[runs.length - 1].push(p)
  })
  return runs
}

// de-CH formats decimals with a point; the UI reads a comma like pct() below
const num = (v: number, digits: number) => v.toFixed(digits).replace('.', ',')

/** Metric value as read on the panel: bytes as GB, CPU as %, load as a plain number (not a percentage). */
/** Percent metrics read as percent; only the byte series are scaled. Keeping this in one place is what stops
 *  swap and steal from printing as gigabytes. */
export const PERCENT: MetricKey[] = ['cpuPercent', 'swapUsedPercent', 'cpuStealPercent']

export function metricText(key: MetricKey, v: number): string {
  if (PERCENT.includes(key)) return `${num(v, 1)} %`
  if (key === 'load1') return num(v, 2)
  return `${num(v / 1e9, 1)} GB`
}

/** 24 h history buckets for one check; null when the strip cannot be shown (kept out of the page state). */
/** Why one outage happened; null on any failure, so the entry simply says it could not load. */
export async function loadOutage(o: { checkId: number; start: string; end: string | null }, fetchFn: typeof fetch = fetch): Promise<OutageCause[] | null> {
  const q = new URLSearchParams({ from: o.start, ...(o.end ? { to: o.end } : {}) })
  try {
    const res = await fetchFn(`/api/checks/${o.checkId}/outage?${q}`)
    const body = (await res.json().catch(() => null)) as { causes?: unknown } | null
    if (res.ok && body && Array.isArray(body.causes) && body.causes.every((c) => !!c && typeof c.message === 'string'
      && typeof c.count === 'number' && typeof c.first === 'string')) return body.causes as OutageCause[]
  } catch {
    // network error: same as an unreadable answer
  }
  return null
}

export async function loadHistory(id: number, fetchFn: typeof fetch = fetch): Promise<HistoryBucket[] | null> {
  try {
    const res = await fetchFn(`/api/checks/${id}/history?hours=24`)
    const body = (await res.json().catch(() => null)) as CheckHistory | null
    if (res.ok && body && Array.isArray(body.buckets)) return body.buckets
  } catch {
    // no strip is worse than a stub strip: keep the page state untouched
  }
  return null
}

/** Bar colour for one bucket: red when checks failed, empty when nothing ran, ok otherwise. */
export function bucketClass(b: HistoryBucket): string {
  if (b.total === 0) return 'strip-empty'
  return b.failed > 0 ? 'strip-bad' : 'strip-ok'
}

/** Counts per label, in the given urgency order; labels not listed come last. */
export function countBy(items: { label: string }[], order: string[]): [string, number][] {
  const counts = new Map<string, number>()
  for (const item of items) counts.set(item.label, (counts.get(item.label) ?? 0) + 1)
  const rank = (label: string) => {
    const i = order.indexOf(label)
    return i < 0 ? order.length : i
  }
  return [...counts].sort((a, b) => rank(a[0]) - rank(b[0]))
}

/** Counts in the header for the Übersicht tab; a calm report simply has no problem count to claim. */
export function overviewCounts(counts: OverviewCounts): [string, number][] {
  return [['Gestört', counts.problem], ['Nicht erreichbar', counts.uncertain], ['Läuft', counts.ok]]
}

/** Verdict line: what needs you, what is unclear, or the quiet all-clear. */
export function verdictText(status: OverviewStatus, counts: OverviewCounts): string {
  if (status === 'PROBLEM') return `Braucht dich: ${counts.problem}`
  if (status === 'UNCERTAIN') return `Unklar: ${counts.uncertain}`
  return 'Nichts gestört'
}

/** A duration in seconds, read as the shortest clear unit. */
export function duration(seconds: number): string {
  if (seconds < 60) return `${Math.floor(seconds)} s`
  const min = Math.floor(seconds / 60)
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} h ${min % 60} min`
  return `${Math.floor(h / 24)} T ${h % 24} h`
}

/** Incident age as text for "seit …": against the report time, so a skewed client clock does not matter. */
export function sinceDuration(iso: string, from: string): string {
  return duration((new Date(from).getTime() - new Date(iso).getTime()) / 1000)
}

export const clock = (iso: string) => new Date(iso).toLocaleTimeString('de-CH')

/** Day heading for the log: today and yesterday by name, older by date. */
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000)
  if (days === 0) return 'Heute'
  if (days === 1) return 'Gestern'
  return d.toLocaleDateString('de-CH', { weekday: 'long', day: '2-digit', month: '2-digit' })
}

/** The day under a rail time when it is not today: short enough for the 36px phone column. */
export function railDay(iso: string, now: string): string {
  const d = new Date(iso)
  return d.toDateString() === new Date(now).toDateString() ? '' : d.toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit' })
}

/** Outages split into day runs, newest first, so a time never stands without its day. */
export function byDay<T>(items: T[], at: (item: T) => string): { day: string; items: T[] }[] {
  const out: { day: string; items: T[] }[] = []
  for (const item of items) {
    const day = dayLabel(at(item))
    if (out.at(-1)?.day === day) out.at(-1)!.items.push(item)
    else out.push({ day, items: [item] })
  }
  return out
}

/** Rail time: hours and minutes only, so a 56 px column stays readable. */
export const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' })

/** Urgency order for the header readout. */
export const CHECK_ORDER = ['Ausgefallen', 'Wird geprüft', 'Erreichbar', 'Pausiert']
export const CONTAINER_ORDER = ['Gestört', 'Nicht erreichbar', 'Unbekannt', 'Gestoppt', 'Läuft']

/** "Seit" reads as a time today, as date + time on older states. */
export function sinceText(iso: string, now = new Date()): string {
  const d = new Date(iso)
  return d.toDateString() === now.toDateString()
    ? d.toLocaleTimeString('de-CH')
    : d.toLocaleString('de-CH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** Host shown under a check name; the whole URL stays in the title. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/**
 * The Compose project a container belongs to. The Docker label is the truth; the `-N` suffix of the name is
 * only a fallback for containers started by hand, and never splits `honcho-api-1` from `honcho-redis-1`.
 */
export function stackOf(c: ContainerView): string | null {
  if (c.stack) return c.stack
  const m = /^(.+)-(\d+)$/.exec(c.name)
  return m ? m[1] : null
}

/**
 * Containers grouped by stack, most urgent group first. A stack that is merely switched off is not urgent:
 * it sorts last, behind everything running, so six idle stacks never push the live ones off the first screen.
 */
export function groupStacks(containers: ContainerView[]): { stack: string; items: ContainerView[] }[] {
  const groups = new Map<string, ContainerView[]>()
  for (const c of containers) {
    const key = stackOf(c) ?? 'Ohne Stack'
    groups.set(key, [...(groups.get(key) ?? []), c])
  }
  const rank = (items: ContainerView[]) => {
    if (items.some((c) => c.state === 'DEGRADED' || c.state === 'UNREACHABLE')) return 0
    if (items.some((c) => c.state === 'UNKNOWN')) return 1
    if (items.some((c) => c.state === 'RUNNING')) return 2
    return 3 // nothing running: intentionally off
  }
  return [...groups]
    .map(([stack, items]) => ({ stack, items }))
    .sort((a, b) => rank(a.items) - rank(b.items) || a.stack.localeCompare(b.stack))
}

/** "vor 8 s" for a source that answered this long ago; null when it never did. */
export function ageText(lastSeenAt: string | null, checkedAt: string): string | null {
  if (!lastSeenAt) return null
  const s = (new Date(checkedAt).getTime() - new Date(lastSeenAt).getTime()) / 1000
  return s < 2 ? 'jetzt' : `vor ${duration(Math.max(0, s))}`
}

export const pct = (v: number | null) => (v == null ? '—' : `${v.toFixed(1).replace('.', ',')} %`)