import { CircleCheck, CircleHelp, ExternalLink, Route, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { IncidentSeverity, Load, OverviewIncident, OverviewReport, OverviewSource, RecentOutage } from './types'
import { ageText, hhmm, clock, duration, sinceDuration, sinceText } from './load'
import { portainerContainerUrl } from './config'
import { Alert } from './state'

const SOURCE_NAME: Record<string, string> = {
  checks: 'Dienstprüfung',
  containers: 'Docker',
  heartbeat: 'Totmann extern',
}

const SOURCE_TONE: Record<string, string> = { OK: '', STALE: 'warn', UNREACHABLE: 'bad', NOT_CONFIGURED: 'muted' }

/** The one sentence at the head of the log: what needs you, what is unclear, or the all-clear. */
function verdict(status: OverviewReport['status'], counts: OverviewReport['counts']): { title: string; sub: string } {
  if (status === 'PROBLEM') {
    return {
      title: counts.problem === 1 ? '1 Vorfall braucht dich' : `${counts.problem} Vorfälle brauchen dich`,
      sub: counts.uncertain > 0
        ? `Dazu ${counts.uncertain} unklare ${counts.uncertain === 1 ? 'Quelle' : 'Quellen'}.`
        : '',
    }
  }
  if (status === 'UNCERTAIN') {
    return { title: counts.uncertain === 1 ? '1 Quelle ist unklar' : `${counts.uncertain} Quellen sind unklar`, sub: 'Nichts ist bestätigt gestört, aber eine Quelle antwortet nicht.' }
  }
  return { title: 'Ruhige Schicht', sub: `Alle ${counts.ok} geprüften Dinge sind in Ordnung, ${counts.stopped} bewusst gestoppt.` }
}

const INCIDENT_TONE: Record<IncidentSeverity, 'bad' | 'warn'> = { PROBLEM: 'bad', UNCERTAIN: 'warn' }
const INCIDENT_ICON: Record<IncidentSeverity, LucideIcon> = { PROBLEM: TriangleAlert, UNCERTAIN: CircleHelp }


function IncidentCard({ inc, checkedAt, onShowDienste }: { inc: OverviewIncident; checkedAt: string; onShowDienste: () => void }) {
  const tone = INCIDENT_TONE[inc.severity]
  const Icon = INCIDENT_ICON[inc.severity]
  const id = `inc-${inc.kind}-${inc.name}`.replace(/[^a-zA-Z0-9-]/g, '-')
  const logsUrl = inc.kind === 'CONTAINER' ? portainerContainerUrl(inc.name) : null
  return (
    <div className="entry">
      <time dateTime={inc.since ?? undefined}>{inc.since ? hhmm(inc.since) : '—'}</time>
      {/* shape carries the severity too: triangle = problem, ring = unclear */}
      <span className={`node ${tone}`} aria-hidden="true">
        {inc.severity === 'PROBLEM' ? <TriangleAlert size={17} strokeWidth={2} /> : <CircleHelp size={17} strokeWidth={2} />}
      </span>
      <article className={`inc ${tone}`}>
        <h2 className="inc-h">
          <button type="button" className="inc-head" aria-expanded="true" aria-controls={id}>
            <span className="inc-title">{inc.name}</span>
            {inc.since && (
              <span className="inc-dur">{sinceDuration(inc.since, checkedAt)}<small>offen</small></span>
            )}
            <span className="inc-line">
              <span className={`chip ${tone}`}><Icon size={13} strokeWidth={2} aria-hidden="true" />{inc.label}</span>
              <span className="hint">seit {inc.since ? sinceText(inc.since) : 'unbekannt'}</span>
            </span>
          </button>
        </h2>
        <div className="inc-body" id={id}>
          <div>
            <div className="inc-inner">
              {inc.detail && (
                <div className="cause">
                  <Route size={16} strokeWidth={1.6} aria-hidden="true" />
                  <span>{inc.detail}</span>
                </div>
              )}
              <div className="acts">
                {logsUrl && (
                  <a className="btn" href={logsUrl}><ExternalLink size={14} strokeWidth={1.6} aria-hidden="true" />Logs in Portainer</a>
                )}
                {inc.kind === 'CHECK' && (
                  <button type="button" className="btn" onClick={onShowDienste}>Zum Dienst</button>
                )}
                {inc.kind === 'SOURCE' && <span className="hint">Die Quelle antwortet nicht. Andere Teile dieser Ansicht können veraltet sein.</span>}
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  )
}

function PastOutage({ outage }: { outage: RecentOutage }) {
  return (
    <div className="entry">
      <time dateTime={outage.start}>{hhmm(outage.start)}</time>
      <span className="node ok" aria-hidden="true"><i /></span>
      <div>
        <div className="ev-t"><b>{outage.name}</b> {duration(outage.durationSeconds)} nicht erreichbar</div>
        <div className="ev-m">
          <span>{outage.failures} fehlgeschlagene {outage.failures === 1 ? 'Prüfung' : 'Prüfungen'}</span>
          <span>{outage.end ? `erholt ${hhmm(outage.end)}` : 'offen'}</span>
        </div>
      </div>
    </div>
  )
}

function Source({ s, checkedAt }: { s: OverviewSource; checkedAt: string }) {
  const age = ageText(s.lastSeenAt, checkedAt)
  return (
    <div className="src">
      <span><i className={`dot ${SOURCE_TONE[s.state]}`} />{SOURCE_NAME[s.name] ?? s.name}</span>
      <time>{age ?? s.label}</time>
    </div>
  )
}

export function OverviewView({ load, onShowDienste }: { load: Load<OverviewReport>; onShowDienste: () => void }) {
  if (load.kind === 'loading') {
    return (
      <div>
        <div className="cards" aria-hidden="true">
          {[0, 1].map((i) => (
            <div className="inc" key={i}>
              <div className="inc-inner"><span className="skel" /><span className="skel" /></div>
            </div>
          ))}
        </div>
        <span className="sr-only">Wird geladen</span>
      </div>
    )
  }
  if (load.kind === 'unreachable') return <Alert detail={load.detail} checkedAt={load.checkedAt} />

  const { checkedAt, status, counts, incidents, sources, recentOutages } = load.report
  const v = verdict(status, counts)
  const age = ageText(sources.find((s) => s.name === 'checks')?.lastSeenAt ?? checkedAt, checkedAt)
  const last = recentOutages[0]

  return (
    <div className="shift">
      <div className="log">
        <div className="entry now">
          <time dateTime={checkedAt}>{clock(checkedAt)}</time>
          <span className="node" aria-hidden="true"><i /></span>
          <div>
            <h1 className={`verdict ${status.toLowerCase()}`}>{v.title}</h1>
            {v.sub && <p className="verdict-sub">{v.sub}</p>}
            <span className="stamp"><span className="nw">Stand <b>{age ?? clock(checkedAt)}</b></span></span>
            <div className="lage-strip" aria-label="Lage kurz">
              <div><b className={counts.problem > 0 ? 'bad' : ''}>{counts.problem}</b><span>Gestört</span></div>
              <div><b className={counts.uncertain > 0 ? 'warn' : ''}>{counts.uncertain}</b><span>Unklar</span></div>
              <div><b>{counts.ok}</b><span title="In Ordnung">OK</span></div>
              <div><b>{counts.stopped}</b><span>Gestoppt</span></div>
            </div>
          </div>
        </div>

        {incidents.map((inc) => (
          <IncidentCard key={`${inc.kind}-${inc.name}`} inc={inc} checkedAt={checkedAt} onShowDienste={onShowDienste} />
        ))}

        {/* the calm entry carries what the verdict line does not: when anything last happened */}
        {incidents.length === 0 && status === 'CALM' && (
          <div className="entry quiet">
            <time>{last ? hhmm(last.start) : '—'}</time>
            <span className="node quiet" aria-hidden="true"><i /></span>
            <div className="ev-t">
              {last
                ? <>Letzte Störung <span className="mono">{last.name}</span>, seither keine Unterbrechung.</>
                : <>Keine Unterbrechung über der Alarmschwelle in sieben Tagen.</>}
            </div>
          </div>
        )}

        <div className="entry day">
          <time />
          <span />
          <div><div className="ev-t">Letzte sieben Tage</div></div>
        </div>

        {recentOutages.length === 0 ? (
          <div className="entry quiet">
            <time>—</time>
            <span className="node quiet" aria-hidden="true"><i /></span>
            <div className="ev-t">Keine Unterbrechung über der Alarmschwelle.</div>
          </div>
        ) : (
          recentOutages.map((o) => <PastOutage key={`${o.checkId}-${o.start}`} outage={o} />)
        )}
      </div>

      <aside className="lage" aria-label="Lage">
        <section>
          <h2><span>Lage</span><span className="mono" style={{ fontWeight: 400, fontSize: 12 }}>{hhmm(checkedAt)}</span></h2>
          <div className="counts">
            <div><b className={counts.problem > 0 ? 'bad' : ''}>{counts.problem}</b><span>Gestört</span></div>
            <div><b className={counts.uncertain > 0 ? 'warn' : ''}>{counts.uncertain}</b><span>Unklar</span></div>
            <div><b>{counts.ok}</b><span>In Ordnung</span></div>
          </div>
        </section>

        {incidents.length > 0 ? (
          <section>
            <h2><span>Nicht in Ordnung</span></h2>
            <ul className="notok">
              {incidents.map((i) => (
                <li key={`${i.kind}-${i.name}`}>
                  {i.severity === 'PROBLEM'
                    ? <TriangleAlert size={16} strokeWidth={1.6} className="bad" aria-hidden="true" />
                    : <CircleHelp size={16} strokeWidth={1.6} className="warn" aria-hidden="true" />}
                  <span>{i.name}<small>{i.label}</small></span>
                  <span className="mono" style={{ color: 'var(--text-3)' }}>{i.since ? sinceDuration(i.since, checkedAt) : '—'}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <section>
            <p className="calmline"><CircleCheck size={16} strokeWidth={1.6} aria-hidden="true" />Alles wie vorgesehen</p>
            <p className="hint" style={{ margin: '8px 0 0' }}>{counts.stopped} Container bewusst gestoppt, {counts.paused} Prüfung pausiert.</p>
          </section>
        )}

        <section>
          <h2><span>Quellen</span></h2>
          <div className="host">
            {sources.map((s) => <Source key={s.name} s={s} checkedAt={checkedAt} />)}
          </div>
        </section>
      </aside>
    </div>
  )
}
