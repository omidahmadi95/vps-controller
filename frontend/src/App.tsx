import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, Cpu, Globe, HardDrive, Layers, type LucideIcon } from 'lucide-react'
import { ChecksView } from './ChecksView'
import { ContainersView } from './ContainersView'
import { OverviewView, Source } from './OverviewView'
import { SystemView } from './SystemView'
import { FilesystemView } from './FilesystemView'
import { DriftView } from './DriftView'
import { clock, loadChecks, loadContainers, loadDockerDisk, loadDrift, loadFilesystems, loadHistory, loadOverview, loadSystem } from './load'
import type { ChecksReport, ContainerReport, DockerDiskReport, DriftReport, FilesystemReport, HistoryBucket, Load, OverviewReport, SystemRange, SystemReport } from './types'

type Tab = 'schichtbuch' | 'dienste' | 'stacks' | 'system' | 'laufwerke'

const TITLE: Record<Tab, string> = { schichtbuch: 'Schichtbuch', dienste: 'Dienste', stacks: 'Stacks', system: 'System', laufwerke: 'Laufwerke' }

const NAV: { tab: Tab; label: string; Icon: LucideIcon }[] = [
  { tab: 'schichtbuch', label: 'Schichtbuch', Icon: BookOpen },
  { tab: 'dienste', label: 'Dienste', Icon: Globe },
  { tab: 'stacks', label: 'Stacks', Icon: Layers },
  { tab: 'system', label: 'System', Icon: Cpu },
  { tab: 'laufwerke', label: 'Laufwerke', Icon: HardDrive },
]

export default function App() {
  const [tab, setTab] = useState<Tab>('schichtbuch')
  const [overview, setOverview] = useState<Load<OverviewReport>>({ kind: 'loading' })
  const [checks, setChecks] = useState<Load<ChecksReport>>({ kind: 'loading' })
  const [containers, setContainers] = useState<Load<ContainerReport>>({ kind: 'loading' })
  const [system, setSystem] = useState<Load<SystemReport>>({ kind: 'loading' })
  const [drift, setDrift] = useState<Load<DriftReport>>({ kind: 'loading' })
  const [filesystems, setFilesystems] = useState<Load<FilesystemReport>>({ kind: 'loading' })
  const [dockerDisk, setDockerDisk] = useState<Load<DockerDiskReport>>({ kind: 'loading' })
  const [systemRange, setSystemRange] = useState<SystemRange>('24h')
  const systemRequest = useRef(0)
  const invalidateSystem = useCallback(() => { systemRequest.current++ }, [])
  const [history, setHistory] = useState<Record<number, HistoryBucket[]>>({})
  const [busy, setBusy] = useState(true)
  const [live, setLive] = useState('')

  const refreshOverview = useCallback(async () => {
    setBusy(true)
    const next = await loadOverview()
    setOverview(next)
    if (next.kind === 'ok') setLive(`Aktualisiert ${clock(next.report.checkedAt)}`)
    setBusy(false)
  }, [])

  const refreshChecks = useCallback(async () => {
    setBusy(true)
    const next = await loadChecks()
    setChecks(next)
    if (next.kind === 'ok') {
      const pairs = await Promise.all(next.report.checks.map(async (c) => [c.id, await loadHistory(c.id)] as const))
      setHistory(Object.fromEntries(pairs.filter((p) => p[1] !== null)) as Record<number, HistoryBucket[]>)
      setLive(`Aktualisiert ${clock(next.report.checkedAt)}`)
    }
    setBusy(false)
  }, [])

  const refreshContainers = useCallback(async () => {
    setBusy(true)
    const [next, nextDrift] = await Promise.all([loadContainers(), loadDrift()])
    setContainers(next)
    setDrift(nextDrift)
    if (next.kind === 'ok') setLive(`Aktualisiert ${clock(next.report.checkedAt)}`)
    setBusy(false)
  }, [])

  const refreshSystem = useCallback(async () => {
    setBusy(true)
    const request = ++systemRequest.current
    const next = await loadSystem(fetch, systemRange)
    if (request !== systemRequest.current) return
    setSystem(next)
    if (next.kind === 'ok') setLive(`Aktualisiert ${clock(next.report.checkedAt)}`)
    setBusy(false)
  }, [systemRange])

  const refreshFilesystems = useCallback(async () => {
    setBusy(true)
    // Docker's measurement can take seconds; the volumes must not wait for it.
    const docker = loadDockerDisk().then(setDockerDisk)
    const next = await loadFilesystems()
    setFilesystems(next)
    await docker
    if (next.kind === 'ok') setLive(`Aktualisiert ${clock(next.report.checkedAt)}`)
    setBusy(false)
  }, [])

  const refresh = { laufwerke: refreshFilesystems, schichtbuch: refreshOverview, dienste: refreshChecks, stacks: refreshContainers, system: refreshSystem }[tab]
  useEffect(() => {
    void refresh()
    return invalidateSystem
  }, [refresh, invalidateSystem])
  useEffect(() => {
    const id = setInterval(() => {
      if (tab === 'schichtbuch') void refreshOverview()
      if (tab === 'dienste') void refreshChecks()
      if (tab === 'system') void refreshSystem()
      if (tab === 'stacks') void refreshContainers()
      if (tab === 'laufwerke') void refreshFilesystems()
    }, 30_000)
    return () => clearInterval(id)
  }, [tab, refreshOverview, refreshChecks, refreshSystem, refreshContainers, refreshFilesystems])

  // Nav counts read the same fixture as the view they lead to.
  const problem = overview.kind === 'ok' ? overview.report.counts.problem : null
  const down = checks.kind === 'ok' ? checks.report.checks.filter((c) => c.state === 'DOWN').length : null
  const degraded = containers.kind === 'ok'
    ? containers.report.containers.filter((c) => c.state === 'DEGRADED' || c.state === 'UNREACHABLE').length : null
  return (
    // the view is on the root so CSS can drop what a view already shows
    <div className={`app tab-${tab}`}>
      <aside className="side" aria-label="Navigation">
        <p className="wordmark"><span className="glyph" aria-hidden="true" />VPS Controller</p>
        <nav className="nav" aria-label="Ansichten">
          {NAV.map(({ tab: t, label, Icon }) => {
            const count = t === 'schichtbuch' ? problem
              : t === 'dienste' ? down
                : t === 'stacks' ? degraded
                  : null
            return (
              <button key={t} type="button" aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
                <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                {label}
                {count != null && count > 0 && <span className="count bad">{count}</span>}
              </button>
            )
          })}
        </nav>
        <div className="side-foot" aria-label="Datenstand">
          {overview.kind === 'ok' && <>
            <span>Stand {clock(overview.report.checkedAt)}</span>
            {overview.report.sources.map((s) => <Source key={s.name} s={s} checkedAt={overview.report.checkedAt} />)}
          </>}
        </div>
      </aside>

      <main>
        <div className="mhead">
          <p className="wordmark"><span className="glyph" aria-hidden="true" />VPS Controller</p>
        </div>

        {/* One page header for every view: the title on the left, the only reload button on the right. */}
        <div className="page-h">
          {tab !== 'schichtbuch' && <h1>{TITLE[tab]}</h1>}
          <button type="button" className="btn" onClick={() => void refresh()} disabled={busy} aria-busy={busy}>
            {busy ? 'Lädt …' : 'Neu laden'}
          </button>
        </div>

        {tab === 'schichtbuch' ? <OverviewView load={overview} onShowDienste={() => setTab('dienste')} onShowLaufwerke={() => setTab('laufwerke')} />
          : tab === 'dienste' ? (
            <>
              <ChecksView load={checks} history={history} />
            </>
          )
            : tab === 'stacks' ? (
              <>
                <DriftView load={drift} />
                <ContainersView load={containers} />
              </>
            ) : tab === 'laufwerke' ? <FilesystemView load={filesystems} docker={dockerDisk} /> : (
              <>
                <SystemView load={system} range={systemRange} onRangeChange={(range) => {
                  if (range === systemRange) return
                  invalidateSystem()
                  setSystem({ kind: 'loading' })
                  setSystemRange(range)
                }} />
              </>
            )}
        <p className="sr-only" role="status" aria-live="polite">{live}</p>
      </main>

      <nav className="tabbar" aria-label="Ansichten">
        {NAV.map(({ tab: t, label, Icon }) => {
          const count = t === 'schichtbuch' ? problem : t === 'dienste' ? down : t === 'stacks' ? degraded : null
          return (
            <button key={t} type="button" aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
              <Icon strokeWidth={1.6} aria-hidden="true" />
              {label}
              {count != null && count > 0 && <span className={`pip ${t === 'schichtbuch' && !problem ? 'warn' : ''}`}>{count}</span>}
            </button>
          )
        })}
      </nav>
    </div>
  )
}