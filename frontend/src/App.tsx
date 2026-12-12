import { useCallback, useEffect, useState } from 'react'
import { BookOpen, Cpu, Globe, Layers, type LucideIcon } from 'lucide-react'
import { ChecksView } from './ChecksView'
import { ContainersView } from './ContainersView'
import { OverviewView, SOURCE_NAME } from './OverviewView'
import { SystemView } from './SystemView'
import { ageText, clock, loadChecks, loadContainers, loadHistory, loadOverview, loadSystem } from './load'
import type { ChecksReport, ContainerReport, HistoryBucket, Load, OverviewReport, SystemReport } from './types'

type Tab = 'schichtbuch' | 'dienste' | 'stacks' | 'system'

const NAV: { tab: Tab; label: string; Icon: LucideIcon }[] = [
  { tab: 'schichtbuch', label: 'Schichtbuch', Icon: BookOpen },
  { tab: 'dienste', label: 'Dienste', Icon: Globe },
  { tab: 'stacks', label: 'Stacks', Icon: Layers },
  { tab: 'system', label: 'System', Icon: Cpu },
]

export default function App() {
  const [tab, setTab] = useState<Tab>('schichtbuch')
  const [overview, setOverview] = useState<Load<OverviewReport>>({ kind: 'loading' })
  const [checks, setChecks] = useState<Load<ChecksReport>>({ kind: 'loading' })
  const [containers, setContainers] = useState<Load<ContainerReport>>({ kind: 'loading' })
  const [system, setSystem] = useState<Load<SystemReport>>({ kind: 'loading' })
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
    const next = await loadContainers()
    setContainers(next)
    if (next.kind === 'ok') setLive(`Aktualisiert ${clock(next.report.checkedAt)}`)
    setBusy(false)
  }, [])

  const refreshSystem = useCallback(async () => {
    setBusy(true)
    const next = await loadSystem()
    setSystem(next)
    if (next.kind === 'ok') setLive(`Aktualisiert ${clock(next.report.checkedAt)}`)
    setBusy(false)
  }, [])

  const refresh = { schichtbuch: refreshOverview, dienste: refreshChecks, stacks: refreshContainers, system: refreshSystem }[tab]
  useEffect(() => {
    void refresh()
  }, [refresh])
  useEffect(() => {
    const id = setInterval(() => {
      if (tab === 'schichtbuch') void refreshOverview()
      if (tab === 'dienste') void refreshChecks()
      if (tab === 'system') void refreshSystem()
    }, 30_000)
    return () => clearInterval(id)
  }, [tab, refreshOverview, refreshChecks, refreshSystem])

  // Nav counts read the same fixture as the view they lead to.
  const problem = overview.kind === 'ok' ? overview.report.counts.problem : null
  const down = checks.kind === 'ok' ? checks.report.checks.filter((c) => c.state === 'DOWN').length : null
  const degraded = containers.kind === 'ok'
    ? containers.report.containers.filter((c) => c.state === 'DEGRADED' || c.state === 'UNREACHABLE').length : null
  const checkedAt = tab === 'schichtbuch'
    ? (overview.kind === 'ok' ? overview.report.checkedAt : null)
    : tab === 'dienste'
      ? (checks.kind === 'ok' ? checks.report.checkedAt : null)
      : tab === 'stacks' && containers.kind === 'ok' ? containers.report.checkedAt : null
  const sources = overview.kind === 'ok' ? overview.report.sources : []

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
          {sources.map((s) => (
            <div className="src" key={s.name}>
              <span><i className={`dot ${s.state === 'OK' ? '' : s.state === 'STALE' ? 'warn' : s.state === 'UNREACHABLE' ? 'bad' : 'muted'}`} />{SOURCE_NAME[s.name] ?? s.name}</span>
              <time>{ageText(s.lastSeenAt, checkedAt ?? new Date().toISOString()) ?? s.label}</time>
            </div>
          ))}
        </div>
      </aside>

      <main>
        <div className="mhead">
          <p className="wordmark"><span className="glyph" aria-hidden="true" />VPS Controller</p>
          <button type="button" className="btn" onClick={() => void refresh()} disabled={busy} aria-busy={busy}>
            {busy ? 'Lädt …' : 'Neu laden'}
          </button>
        </div>

        {tab === 'schichtbuch' ? <OverviewView load={overview} onShowDienste={() => setTab('dienste')} />
          : tab === 'dienste' ? (
            <>
              <div className="page-h"><h1>Dienste</h1><span className="sub">{checks.kind === 'ok' ? `${checks.report.checks.length} Prüfungen` : ''}</span></div>
              <ChecksView load={checks} history={history} />
            </>
          )
            : tab === 'stacks' ? (
              <>
                <div className="page-h"><h1>Stacks</h1><span className="sub">Docker, nur lesend</span></div>
                <ContainersView load={containers} />
              </>
            ) : (
              <>
                <div className="page-h"><h1>System</h1><span className="sub">Prometheus, 24 h</span></div>
                <SystemView load={system} />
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
