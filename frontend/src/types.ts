export type ContainerState = 'RUNNING' | 'DEGRADED' | 'STOPPED' | 'UNREACHABLE' | 'UNKNOWN'

export interface ContainerView {
  name: string
  image: string
  state: ContainerState
  label: string
  detail: string
  /** Compose project from the Docker label; null for containers started by hand. */
  stack: string | null
  /** Explicit `vps-controller.category` label, or null when the container declares none. */
  category?: 'agent' | 'app' | null
}

export interface ContainerReport {
  checkedAt: string
  containers: ContainerView[]
}

export type CheckState = 'UP' | 'DOWN' | 'PENDING' | 'PAUSED'

export interface CheckView {
  id: number
  name: string
  url: string
  state: CheckState
  label: string
  since: string | null
  lastCheckedAt: string | null
  lastStatusCode: number | null
  lastLatencyMs: number | null
  lastError: string | null
  uptime24h: number | null
  uptime30d: number | null
}

export interface ChecksReport {
  checkedAt: string
  checks: CheckView[]
}

export interface HistoryBucket {
  start: string
  total: number
  failed: number
  avgLatencyMs: number | null
}

export interface CheckHistory {
  checkId: number
  from: string
  to: string
  buckets: HistoryBucket[]
}

/** What a view shows: a report, or the reason there is none. Never a silent empty list. */
export type Load<T> =
  | { kind: 'loading' }
  | { kind: 'ok'; report: T }
  | { kind: 'unreachable'; detail: string; checkedAt: string }

export type OverviewStatus = 'PROBLEM' | 'UNCERTAIN' | 'CALM'
export type IncidentKind = 'CHECK' | 'CONTAINER' | 'SOURCE' | 'ALERT'
export type IncidentSeverity = 'PROBLEM' | 'UNCERTAIN' | 'INFORMATIONAL'
export type SourceName = 'checks' | 'containers' | 'heartbeat' | 'alerts'
export type SourceState = 'OK' | 'STALE' | 'UNREACHABLE' | 'NOT_CONFIGURED'

/** The two severities the Prometheus rules label; an ALERT incident carries one of these as its state. */
export type AlertState = 'CRITICAL' | 'WARNING'

export interface OverviewCounts {
  problem: number
  uncertain: number
  ok: number
  stopped: number
  paused: number
}

export interface OverviewIncident {
  kind: IncidentKind
  severity: IncidentSeverity
  name: string
  /** CheckState or ContainerState for CHECK/CONTAINER, the source state for SOURCE, CRITICAL/WARNING for ALERT. */
  state: CheckState | ContainerState | SourceState | AlertState
  label: string
  since: string | null
  detail: string | null
  checkId: number | null
  /** set only for an alert about one volume */
  mountpoint?: string | null
}

export interface OverviewSource {
  name: SourceName
  state: SourceState
  label: string
  lastSeenAt: string | null
}

export interface RecentOutage {
  checkId: number
  name: string
  start: string
  end: string | null
  durationSeconds: number
  failures: number
  host?: string | null
  /** a probe of this run could not resolve the name: it never reached any server */
  nameResolution?: boolean
}

/** Outages that share a proven part of their path (today: name resolution across several domains). */
export interface OutageGroup {
  kind: 'NAME_RESOLUTION'
  start: string
  end: string | null
  domains: number
  members: RecentOutage[]
}

/** Median response time of the successful probes in the hour before an outage and in the day before that hour. */
export interface LatencyBefore {
  hourMs: number | null
  baselineMs: number | null
  /** true only when the backend judged it a real slowdown, not jitter */
  slower: boolean
}

export interface OutageCause {
  statusCode: number | null
  message: string
  /** where in the chain the failure points; null when the evidence does not say */
  hint: string | null
  count: number
  first: string
  last: string
}

export interface OverviewReport {
  checkedAt: string
  status: OverviewStatus
  counts: OverviewCounts
  incidents: OverviewIncident[]
  sources: OverviewSource[]
  recentOutages: RecentOutage[]
  outageGroups?: OutageGroup[]
}

export type MetricKey =
  | 'diskFreeBytes'
  | 'memoryAvailableBytes'
  | 'cpuPercent'
  | 'load1'
  | 'swapUsedPercent'
  | 'cpuStealPercent'
export type SystemRange = '1h' | '6h' | '24h' | '7d'
export interface HostSnapshot {
  diskTotalBytes: number | null
  memoryTotalBytes: number | null
  swapTotalBytes: number | null
  cpuCores: number | null
  uptimeSeconds: number | null
  networkRxBytesPerSecond: number | null
  networkTxBytesPerSecond: number | null
  diskReadBytesPerSecond: number | null
  diskWriteBytesPerSecond: number | null
  load5: number | null
  load15: number | null
  cpuIoWaitPercent: number | null
  inodesUsedPercent: number | null
}
/** [unix seconds, value]; missing samples stay gaps. */
export type MetricPoint = [number, number]

/** One mounted volume; {@code availBytesPerDay} < 0 means free space shrinks over the last 7 days. */
export interface Filesystem {
  mountpoint: string
  sizeBytes: number | null
  availBytes: number | null
  inodesUsedPercent: number | null
  availBytesPerDay: number | null
  availSwingBytes?: number | null
  /** null = the exporter did not say; only true is a finding */
  readonly?: boolean | null
  deviceError?: boolean | null
}

export interface DirectoryEntry {
  path: string
  name: string
  bytes: number
  hasChildren: boolean
}

/** One level of the host's directory-size scan: sizes only, never file names or contents. */
export interface DirectoryReport {
  checkedAt: string
  scannedAt: string | null
  stale: boolean
  root: string
  path: string
  bytes: number
  restBytes: number
  children: DirectoryEntry[]
}

export interface DockerDiskKind {
  key: 'images' | 'containers' | 'volumes' | 'buildCache'
  count: number | null
  active: number | null
  sizeBytes: number | null
  reclaimableBytes: number | null
}

/** An image's sizeBytes is its own layers only: what deleting it would free. */
export interface DockerDiskItem {
  name: string
  sizeBytes: number
  users: number
}

export interface DockerDiskReport {
  measuredAt: string
  kinds: DockerDiskKind[]
  images: DockerDiskItem[]
  volumes: DockerDiskItem[]
}

export interface FilesystemReport {
  checkedAt: string
  filesystems: Filesystem[]
}

export type Expectation = 'ACTIVE' | 'PAUSED' | 'NONE'
export type DriftVerdict = 'MISSING' | 'UNEXPECTED' | 'RULE_MISMATCH' | 'STALE_RULE' | 'ONLY_IN_RULE' | 'OK'

export interface DriftItem {
  container: string
  agent: string | null
  agentName: string | null
  inventory: Expectation
  /** null = the alert rule could not be read; no rule finding is then made */
  rule: Expectation | null
  state: ContainerState | null
  stateLabel: string
  verdict: DriftVerdict
  label: string
}

export interface DriftReport {
  checkedAt: string
  inventoryGeneratedAt: string | null
  ruleSource: 'OK' | 'UNAVAILABLE' | 'NOT_CONFIGURED'
  items: DriftItem[]
}

export interface SystemReport {
  checkedAt: string
  series: Record<MetricKey, MetricPoint[]>
  host?: Partial<HostSnapshot> | null
}