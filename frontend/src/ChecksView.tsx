import { useState } from 'react'
import type { ChecksReport, HistoryBucket, Load } from './types'
import { bucketClass, clock, hostOf, pct, sinceText } from './load'
import { Alert, Skeleton, StateChip } from './state'

const COLS = ['Zustand', 'Name', 'Verfügbarkeit 24 h', '30 d', 'Antwortzeit', 'Seit', '24 h']

function Strip({ buckets }: { buckets?: HistoryBucket[] }) {
  if (!buckets) return <span className="strip-none">—</span>
  return (
    <span className="strip" role="img" aria-label="Verlauf der letzten 24 Stunden">
      {buckets.map((b) => (
        <span
          key={b.start}
          className={`tick ${bucketClass(b)}`}
          title={`${clock(b.start)} · ${b.total === 0 ? 'keine Prüfungen' : `${b.total} Prüfungen, ${b.failed} fehlgeschlagen`}`}
        />
      ))}
    </span>
  )
}

export function ChecksView({ load, history }: { load: Load<ChecksReport>; history: Record<number, HistoryBucket[]> }) {
  const [query, setQuery] = useState('')
  const [state, setState] = useState('all')
  const [sort, setSort] = useState('urgency')
  if (load.kind === 'loading') return <Skeleton cols={COLS} />
  if (load.kind === 'unreachable') return <Alert detail={load.detail} checkedAt={load.checkedAt} />
  const { checks } = load.report
  if (checks.length === 0) return <p className="empty">Keine Dienste konfiguriert</p>
  const needle = query.trim().toLocaleLowerCase('de-CH')
  const measured = checks.map((c) => c.lastLatencyMs).filter((v): v is number => v != null)
  const meanLatency = measured.length > 0 ? measured.reduce((a, b) => a + b, 0) / measured.length : null
  const priority = { DOWN: 0, PENDING: 1, UP: 2, PAUSED: 3 }
  const visible = checks.filter((c) => (state === 'all' || c.state === state)
    && `${c.name} ${c.url}`.toLocaleLowerCase('de-CH').includes(needle))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'de-CH')
      : sort === 'latency' ? (a.lastLatencyMs ?? Infinity) - (b.lastLatencyMs ?? Infinity)
      : priority[a.state] - priority[b.state])
  return (
    <>
      {/* Numbers we can compute honestly: state counts and a mean of the measured latencies. A mean of the
          per-service availability percentages would suggest a service-level figure the data does not carry. */}
      <dl className="check-summary" aria-label="Übersicht der Prüfungen">
        <div><dt>Prüfungen</dt><dd>{checks.length}</dd></div>
        <div><dt>Erreichbar</dt><dd>{checks.filter((c) => c.state === 'UP').length}</dd></div>
        {checks.some((c) => c.state === 'DOWN') && <div><dt>Ausgefallen</dt><dd className="bad">{checks.filter((c) => c.state === 'DOWN').length}</dd></div>}
        {checks.some((c) => c.state === 'PENDING') && <div><dt>Unklar</dt><dd className="warn">{checks.filter((c) => c.state === 'PENDING').length}</dd></div>}
        {checks.some((c) => c.state === 'PAUSED') && <div><dt>Pausiert</dt><dd>{checks.filter((c) => c.state === 'PAUSED').length}</dd></div>}
        {meanLatency != null && <div><dt>Ø Antwortzeit</dt><dd>{Math.round(meanLatency)} ms</dd></div>}
      </dl>
      <div className="filterbar" role="search" aria-label="Dienste filtern">
        <label className="search-field">Dienste suchen
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name oder Adresse" />
        </label>
        <label>Zustand filtern
          <select value={state} onChange={(e) => setState(e.target.value)}>
            <option value="all">Alle Zustände</option><option value="DOWN">Ausgefallen</option>
            <option value="PENDING">Unklar</option><option value="UP">Erreichbar</option><option value="PAUSED">Pausiert</option>
          </select>
        </label>
        <label>Sortieren nach
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="urgency">Dringlichkeit</option><option value="name">Name A–Z</option><option value="latency">Antwortzeit aufsteigend</option>
          </select>
        </label>
        {(query !== '' || state !== 'all' || sort !== 'urgency') && <button type="button" className="btn" onClick={() => { setQuery(''); setState('all'); setSort('urgency') }}>Filter zurücksetzen</button>}
      </div>
      <p className="result-count" role="status" aria-label="Suchergebnis">{visible.length === 0 ? 'Keine Dienste gefunden' : `${visible.length} von ${checks.length} Diensten`}</p>
      {visible.length > 0 && <div className="card scroll checks-table">
        <table>
          <thead>
            <tr>
              <th>Zustand</th>
              <th>Name</th>
              <th className="num col-uptime">Verfügbarkeit 24 h</th>
              <th className="num col-30">30 d</th>
              <th className="num col-latency">Antwortzeit</th>
              <th className="col-since">Seit</th>
              <th className="col-strip">24 h</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((c) => (
              <tr key={c.id} className={c.state === 'DOWN' ? 'row-bad' : c.state === 'PENDING' ? 'row-warn' : ''}>
                <td style={{ width: 1 }}><StateChip state={c.state} label={c.label} /></td>
                <td>
                  <span className="name">
                    <span className="title" title={c.url}>{c.name}</span>
                    <span className="hostname col-host">{hostOf(c.url)}</span>
                    {c.lastError && <span className={c.state === 'PAUSED' ? 'hint' : 'err'}>{c.lastError}</span>}
                  </span>
                </td>
                <td className="num col-uptime" data-label="Verfügbarkeit 24 h">{pct(c.uptime24h)}</td>
                <td className="num col-30">{pct(c.uptime30d)}</td>
                <td className="num col-latency" data-label="Antwortzeit">{c.lastLatencyMs == null ? '—' : `${c.lastLatencyMs} ms`}</td>
                <td className="col-since">{c.since ? sinceText(c.since) : '—'}</td>
                <td className="col-strip"><Strip buckets={history[c.id]} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
    </>
  )
}