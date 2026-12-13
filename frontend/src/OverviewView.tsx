import { Fragment, useState } from 'react'
import { CircleCheck, CircleHelp, Clock, ExternalLink, Route, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { IncidentSeverity, Load, OverviewIncident, OverviewReport, OverviewSource, OutageCause, RecentOutage } from './types'
import { ageText, byDay, hhmm, railDay, clock, duration, loadOutage, sinceDuration, sinceText } from './load'
import { portainerContainerUrl } from './config'
import { Alert } from './state'

const SOURCE_NAME: Record<string, string> = {
  checks: 'Dienstprüfung',
  containers: 'Docker',
  heartbeat: 'Totmann extern',
  alerts: 'Prometheus-Alarme',
}

const SOURCE_TONE: Record<string, string> = { OK: '', STALE: 'warn', UNREACHABLE: 'bad', NOT_CONFIGURED: 'muted' }

/** The one sentence at the head of the log: what needs you, what is unclear, or the all-clear. */
function verdict(status: OverviewReport['status'], counts: OverviewReport['counts'], incidents: OverviewIncident[]): { title: string; sub: string } {
  const warnings = incidents.filter((i) => i.severity === 'UNCERTAIN' && i.kind === 'ALERT').length
  const sources = incidents.filter((i) => i.severity === 'UNCERTAIN' && i.kind === 'SOURCE').length
  const other = Math.max(0, counts.uncertain - warnings - sources)
  const unclear = [
    warnings > 0 ? `${warnings} ${warnings === 1 ? 'Warnung' : 'Warnungen'}` : '',
    sources > 0 ? `${sources} ${sources === 1 ? 'Quelle' : 'Quellen'} unklar` : '',
    other > 0 ? `${other} ${other === 1 ? 'Zustand' : 'Zustände'} unklar` : '',
  ].filter(Boolean).join(' · ')
  if (status === 'PROBLEM') {
    return {
      title: counts.problem === 1 ? '1 Vorfall braucht dich' : `${counts.problem} Vorfälle brauchen dich`,
      sub: unclear ? `Dazu ${unclear}.` : '',
    }
  }
  if (status === 'UNCERTAIN') {
    return {
      title: sources > 0 && warnings === 0 && other === 0
        ? `${sources} ${sources === 1 ? 'Quelle ist' : 'Quellen sind'} unklar`
        : unclear || 'Zustand unklar',
      sub: sources > 0 || other > 0
        ? 'Nicht alle Zustände sind bestätigt.'
        : 'Keine bestätigten Ausfälle.',
    }
  }
  return { title: 'Ruhige Schicht', sub: `${counts.ok} in Ordnung · ${counts.stopped} gestoppt` }
}

/**
 * A stale expectation is not an outage, so it is muted rather than alarming and its node is a dot, matching the
 * triangle = problem, ring = unclear, dot = note shape code in DESIGN.md.
 */
const INCIDENT_TONE: Record<IncidentSeverity, 'bad' | 'warn' | 'muted'> = {
  PROBLEM: 'bad',
  UNCERTAIN: 'warn',
  INFORMATIONAL: 'muted',
}
const INCIDENT_ICON: Record<IncidentSeverity, LucideIcon> = {
  PROBLEM: TriangleAlert,
  UNCERTAIN: CircleHelp,
  INFORMATIONAL: Clock,
}


function IncidentCard({ inc, checkedAt, onShowDienste, onShowLaufwerke }: { inc: OverviewIncident; checkedAt: string; onShowDienste: () => void; onShowLaufwerke?: () => void }) {
  const tone = INCIDENT_TONE[inc.severity]
  const Icon = INCIDENT_ICON[inc.severity]
  const id = `inc-${inc.kind}-${inc.name}`.replace(/[^a-zA-Z0-9-]/g, '-')
  const logsUrl = inc.kind === 'CONTAINER' ? portainerContainerUrl(inc.name) : null
  return (
    <div className="entry">
      {/* an incident that began yesterday must not read as 22:40 today */}
      <time dateTime={inc.since ?? undefined}>{inc.since ? <>{hhmm(inc.since)}{railDay(inc.since, checkedAt) && <small>{railDay(inc.since, checkedAt)}</small>}</> : '—'}</time>
      {/* shape carries the severity too: triangle = problem, ring = unclear */}
      <span className={`node ${tone}`} aria-hidden="true">
        {inc.severity === 'INFORMATIONAL' ? <i /> : <Icon size={17} strokeWidth={2} />}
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
                {inc.mountpoint && onShowLaufwerke && (
                  <button type="button" className="btn" onClick={onShowLaufwerke}>Zu Laufwerke</button>
                )}
                {inc.kind === 'SOURCE' && <span className="hint">{inc.state === 'UNREACHABLE' ? 'Die Quelle antwortet nicht.' : 'Die Quelle liefert keinen aktuellen Zustand.'} Andere Teile dieser Ansicht können veraltet sein.</span>}
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  )
}

function PastOutage({ outage }: { outage: RecentOutage }) {
  const [causes, setCauses] = useState<OutageCause[] | null | 'loading' | undefined>(undefined)
  const id = `cause-${outage.checkId}-${outage.start}`
  const toggle = () => {
    if (causes !== undefined) return setCauses(undefined)
    setCauses('loading')
    void loadOutage(outage).then(setCauses)
  }
  return (
    <div className="entry">
      <time dateTime={outage.start}>{hhmm(outage.start)}</time>
      <span className="node ok" aria-hidden="true"><i /></span>
      <div>
        <div className="ev-t"><b>{outage.name}</b> {duration(outage.durationSeconds)} nicht erreichbar</div>
        <div className="ev-m">
          <span>{outage.failures} fehlgeschlagene {outage.failures === 1 ? 'Prüfung' : 'Prüfungen'}</span>
          <span>{outage.end ? `erholt ${hhmm(outage.end)}` : 'offen'}</span>
          <button type="button" className="cause-btn" aria-expanded={causes !== undefined} aria-controls={id} onClick={toggle}>Ursache</button>
        </div>
        {causes !== undefined && (
          <div id={id} className="causes" aria-live="polite">
            {causes === 'loading' ? <span className="hint">Lädt …</span>
              : causes === null ? <span className="hint">Ursache nicht abrufbar</span>
                : causes.length === 0 ? <span className="hint">Keine Fehlermeldung gespeichert</span>
                  : <ul>{causes.map((c) => (
                    <li key={`${c.message}-${c.first}`}>
                      <span className="mono">{c.message}</span>
                      {c.hint && <span className="cause-hint">{c.hint}</span>}
                      <span className="cause-n">{c.count}× · {c.first === c.last ? hhmm(c.first) : `${hhmm(c.first)}–${hhmm(c.last)}`}</span>
                    </li>
                  ))}</ul>}
          </div>
        )}
      </div>
    </div>
  )
}

export function Source({ s, checkedAt }: { s: OverviewSource; checkedAt: string }) {
  const age = ageText(s.lastSeenAt, checkedAt)
  return (
    <div className="src">
      <span><i className={`dot ${SOURCE_TONE[s.state]}`} />{SOURCE_NAME[s.name] ?? s.name}</span>
      <span className="source-state">{s.state !== 'OK' && <span>{s.label}</span>}<time>{age ?? (s.state === 'OK' ? s.label : '—')}</time></span>
    </div>
  )
}

export function OverviewView({ load, onShowDienste, onShowLaufwerke }: { load: Load<OverviewReport>; onShowDienste: () => void; onShowLaufwerke?: () => void }) {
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
  const needsYou = incidents.filter((i) => i.severity !== 'INFORMATIONAL')
  const notes = incidents.filter((i) => i.severity === 'INFORMATIONAL')
  const v = verdict(status, counts, incidents)
  const age = ageText(sources.find((s) => s.name === 'checks')?.lastSeenAt ?? checkedAt, checkedAt)

  return (
    <div className="shift">
      <div className="log">
        <div className="entry now">
          <time dateTime={checkedAt}>{hhmm(checkedAt)}</time>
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
          <IncidentCard key={`${inc.kind}-${inc.name}`} inc={inc} checkedAt={checkedAt} onShowDienste={onShowDienste} onShowLaufwerke={onShowLaufwerke} />
        ))}

        <h2 className="sec">Letzte sieben Tage</h2>

        {recentOutages.length === 0 ? (
          <div className="entry quiet">
            <time>—</time>
            <span className="node quiet" aria-hidden="true"><i /></span>
            <div className="ev-t">Keine Unterbrechung über der Alarmschwelle.</div>
          </div>
        ) : (
          byDay(recentOutages, (o) => o.start).map(({ day, items }) => (
            <Fragment key={day}>
              <div className="entry day">
                <time />
                <span />
                <div><div className="ev-t">{day}</div></div>
              </div>
              {items.map((o) => <PastOutage key={`${o.checkId}-${o.start}`} outage={o} />)}
            </Fragment>
          ))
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

        {needsYou.length > 0 ? (
          <section>
            <h2><span>Nicht in Ordnung</span></h2>
            <ul className="notok">
              {needsYou.map((i) => (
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

        {notes.length > 0 && (
          <section>
            <h2><span>Hinweise</span></h2>
            <ul className="notok">
              {notes.map((i) => (
                <li key={`${i.kind}-${i.name}`}>
                  <Clock size={16} strokeWidth={1.6} aria-hidden="true" />
                  <span>{i.name}<small>{i.label}</small></span>
                  <span className="mono" style={{ color: 'var(--text-3)' }}>{i.since ? sinceDuration(i.since, checkedAt) : '—'}</span>
                </li>
              ))}
            </ul>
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