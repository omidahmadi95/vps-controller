import { useCallback, useEffect, useState } from 'react'
import { ChecksView } from './ChecksView'
import { ContainersView } from './ContainersView'
import { OverviewView } from './OverviewView'
import { SystemView } from './SystemView'
import { clock, countBy, loadChecks, loadContainers, loadHistory, loadOverview, loadSystem, overviewCounts, CHECK_ORDER, CONTAINER_ORDER } from './load'
import { Readout } from './state'
import type { ChecksReport, ContainerReport, HistoryBucket, Load, OverviewReport, SystemReport } from './types'

type Tab = 'uebersicht' | 'dienste' | 'container' | 'system'

export default function App() {
  const [tab, setTab] = useState<Tab>('uebersicht')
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

  const refresh = { uebersicht: refreshOverview, dienste: refreshChecks, container: refreshContainers, system: refreshSystem }[tab]
  useEffect(() => {
    void refresh()
  }, [refresh])
  useEffect(() => {
    const id = setInterval(() => {
      if (tab === 'uebersicht') void refreshOverview()
      if (tab === 'dienste') void refreshChecks()
      if (tab === 'system') void refreshSystem()
    }, 30_000)
    return () => clearInterval(id)
  }, [tab, refreshOverview, refreshChecks, refreshSystem])

  const counts = tab === 'uebersicht'
    ? (overview.kind === 'ok' ? overviewCounts(overview.report.counts) : null)
    : tab === 'dienste'
      ? (checks.kind === 'ok' ? countBy(checks.report.checks, CHECK_ORDER) : null)
      : tab === 'container' && containers.kind === 'ok' ? countBy(containers.report.containers, CONTAINER_ORDER) : null
  const checkedAt = tab === 'uebersicht'
    ? (overview.kind === 'ok' ? overview.report.checkedAt : null)
    : tab === 'dienste'
      ? (checks.kind === 'ok' ? checks.report.checkedAt : null)
      : tab === 'container' && containers.kind === 'ok' ? containers.report.checkedAt : null

  return (
    <>
      <header className="top">
        <div className="wrap">
          <div className="bar">
            <h1 className="brand">VPS Controller</h1>
            <nav className="tabs" aria-label="Ansicht">
              <button type="button" aria-pressed={tab === 'uebersicht'} onClick={() => setTab('uebersicht')}>Übersicht</button>
              <button type="button" aria-pressed={tab === 'dienste'} onClick={() => setTab('dienste')}>Dienste</button>
              <button type="button" aria-pressed={tab === 'container'} onClick={() => setTab('container')}>Container</button>
              <button type="button" aria-pressed={tab === 'system'} onClick={() => setTab('system')}>System</button>
            </nav>
            <button type="button" className="reload" onClick={() => void refresh()} disabled={busy} aria-busy={busy}>
              {busy ? 'Lädt …' : 'Neu laden'}
            </button>
          </div>
          <Readout counts={counts} checkedAt={checkedAt} />
        </div>
      </header>
      <main className="wrap" aria-busy={busy}>
        {tab === 'uebersicht' ? <OverviewView load={overview} onShowDienste={() => setTab('dienste')} />
          : tab === 'dienste' ? <ChecksView load={checks} history={history} />
          : tab === 'container' ? <ContainersView load={containers} />
          : <SystemView load={system} />}
      </main>
      <p className="sr-only" role="status" aria-live="polite">{live}</p>
    </>
  )
}
