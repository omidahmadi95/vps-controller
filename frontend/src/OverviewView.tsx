import { Fragment, useState } from 'react'
import { CircleCheck, CircleHelp, Clock, Copy, ExternalLink, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { IncidentSeverity, Load, OverviewIncident, OverviewReport, OverviewSource, OutageCause, OutageGroup, RecentOutage } from './types'
import { ageText, clock, dayLanes, duration, handoffText, hhmm, loadOutage, sinceDuration } from './load'
import type { Lane } from './load'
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


/** dd.mm. HH:MM — times on this page span seven days, so every one carries its date. */
const stamp = (iso: string) => `${new Date(iso).toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit' })} ${hhmm(iso)}`

function IncidentRow({ inc, checkedAt, onShowDienste, onShowLaufwerke }: { inc: OverviewIncident; checkedAt: string; onShowDienste: () => void; onShowLaufwerke?: () => void }) {
  const tone = INCIDENT_TONE[inc.severity]
  const Icon = INCIDENT_ICON[inc.severity]
  const logsUrl = inc.kind === 'CONTAINER' ? portainerContainerUrl(inc.name) : null
  return (
    <article className={`inc ${tone}`}>
      <time className="inc-since" dateTime={inc.since ?? undefined}>{inc.since ? stamp(inc.since) : 'seit unbekannt'}</time>
      <div className="inc-body">
        <h3 className="inc-title">{inc.name} <span className={`chip ${tone}`}><Icon size={13} strokeWidth={2} aria-hidden="true" />{inc.label}</span></h3>
        {inc.detail && <p className="inc-detail">{inc.detail}</p>}
        {inc.kind === 'SOURCE' && <p className="hint">{inc.state === 'UNREACHABLE' ? 'Die Quelle antwortet nicht.' : 'Die Quelle liefert keinen aktuellen Zustand.'} Andere Teile dieser Ansicht können veraltet sein.</p>}
      </div>
      <span className="inc-dur">{inc.since ? sinceDuration(inc.since, checkedAt) : '—'}<small>offen</small></span>
      <div className="acts">
        {logsUrl && <a className="btn" href={logsUrl}><ExternalLink size={14} strokeWidth={1.6} aria-hidden="true" />Logs in Portainer</a>}
        {inc.kind === 'CHECK' && <button type="button" className="btn" onClick={onShowDienste}>Zum Dienst</button>}
        {inc.mountpoint && onShowLaufwerke && <button type="button" className="btn" onClick={onShowLaufwerke}>Zu Laufwerke</button>}
        {inc.kind !== 'SOURCE' && <HandoffButton inc={inc} checkedAt={checkedAt} />}
      </div>
    </article>
  )
}

/** Copies a ready handoff for the operator; the button says what happened, a screen reader hears it once. */
function HandoffButton({ inc, checkedAt }: { inc: OverviewIncident; checkedAt: string }) {
  const [done, setDone] = useState<'' | 'Kopiert' | 'Kopieren nicht möglich'>('')
  const copy = () => {
    const reset = () => setTimeout(() => setDone(''), 2500)
    if (!navigator.clipboard) { setDone('Kopieren nicht möglich'); reset(); return }
    navigator.clipboard.writeText(handoffText(inc, checkedAt))
      .then(() => setDone('Kopiert'), () => setDone('Kopieren nicht möglich')).finally(reset)
  }
  return <button type="button" className="btn" onClick={copy} aria-live="polite"><Copy size={14} strokeWidth={1.6} aria-hidden="true" />{done || 'Übergabe kopieren'}</button>
}

/** A stale expectation is not an outage: one muted line, never a card that competes with a real incident. */
function NoteRow({ inc }: { inc: OverviewIncident }) {
  return (
    <p className="note">
      <span className="chip muted"><Clock size={13} strokeWidth={2} aria-hidden="true" />{inc.label}</span>
      <span><b>{inc.name}</b>{inc.detail && ` · ${inc.detail}`}{inc.since && ` · seit ${stamp(inc.since)}`}</span>
    </p>
  )
}

const DAY = new Intl.DateTimeFormat('de-CH', { weekday: 'short' })

/** Seven times 24 h reach into an eighth calendar day; that day gets a band too when an outage began on it. */
function laneDays(outages: RecentOutage[], now: string): number {
  const midnight = (iso: string) => new Date(iso).setHours(0, 0, 0, 0)
  const today = midnight(now)
  const oldest = Math.min(today, ...outages.map((o) => midnight(o.start)))
  return Math.max(7, Math.round((today - oldest) / 864e5) + 1) // round: a clock change makes one day 23 or 25 h
}

function laneCount(l: Lane): string {
  const parts = [l.outages ? `${l.outages} ${l.outages === 1 ? 'Ausfall' : 'Ausfälle'}` : '', l.open ? `${l.open} offen` : '']
  return parts.filter(Boolean).join(' · ') || 'ruhig'
}

/** Seven local days as 24-hour bands: when it broke matters as much as how often. The list below is the text. */
function Lanes({ lanes, checkedAt }: { lanes: Lane[]; checkedAt: string }) {
  const nowPct = (() => {
    const n = new Date(checkedAt)
    const d = new Date(n)
    d.setHours(0, 0, 0, 0)
    return ((n.getTime() - d.getTime()) / 864e5) * 100
  })()
  return (
    <div className="lanes">
      {lanes.map((l, i) => (
        <Fragment key={l.start}>
          <span className="lane-day">{i === 0 ? <b>Heute</b> : <b>{DAY.format(new Date(l.start)).replace('.', '')}</b>} {new Date(l.start).toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit' })}</span>
          <div className="lane" aria-hidden="true">
            {l.segments.map((s, j) => <i key={j} className={s.open ? 'open' : undefined} style={{ left: `${s.from}%`, width: `${s.to - s.from}%` }} />)}
            {i === 0 && <span className="lane-now" style={{ left: `${nowPct}%` }} />}
          </div>
          <span className="lane-n">{laneCount(l)}</span>
        </Fragment>
      ))}
      <div className="lane-axis" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>
    </div>
  )
}

const key = (o: RecentOutage) => `${o.checkId}-${o.start}`

/** One row for outages with a proven shared path; the single cases stay one click away. */
function PastGroup({ group, checkedAt }: { group: OutageGroup; checkedAt: string }) {
  const seconds = Math.round(((group.end ? new Date(group.end) : new Date(checkedAt)).getTime() - new Date(group.start).getTime()) / 1000)
  return (
    <li className="past past-group">
      <details>
        <summary>
          <time dateTime={group.start}>{stamp(group.start)}</time>
          <span><b>{group.members.length} Dienste auf {group.domains} Domains</b> <span className="hint">Namensauflösung gescheitert · gemeinsam ist der Resolver des prüfenden Servers oder ein gemeinsamer DNS-Anbieter</span></span>
          <span className="past-dur">{duration(seconds)}</span>
        </summary>
        <ul className="pasts">{group.members.map((o) => <PastOutage key={key(o)} outage={o} />)}</ul>
      </details>
    </li>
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
    <li className="past">
      <time dateTime={outage.start}>{stamp(outage.start)}</time>
      <span><b>{outage.name}</b> <span className="hint">{outage.failures} fehlgeschlagene {outage.failures === 1 ? 'Prüfung' : 'Prüfungen'} · {outage.end ? `erholt ${hhmm(outage.end)}` : 'offen'}</span></span>
      <span className="past-dur">{duration(outage.durationSeconds)}</span>
      <button type="button" className="cause-btn" aria-expanded={causes !== undefined} aria-controls={id} onClick={toggle}>Ursache</button>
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
    </li>
  )
}

/** Singles and groups in one newest-first list; an outage inside a group is not listed again on its own. */
function pastRows(outages: RecentOutage[], groups: OutageGroup[]): (RecentOutage | OutageGroup)[] {
  const grouped = new Set(groups.flatMap((g) => g.members.map(key)))
  return [...outages.filter((o) => !grouped.has(key(o))), ...groups].sort((a, b) => b.start.localeCompare(a.start))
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
        <div className="sys-loading" aria-hidden="true"><span className="skel" /><span className="skel" /></div>
        <span className="sr-only">Wird geladen</span>
      </div>
    )
  }
  if (load.kind === 'unreachable') return <Alert detail={load.detail} checkedAt={load.checkedAt} />

  const report = load.report
  const { checkedAt, status, counts, incidents, sources, recentOutages } = report
  const needsYou = incidents.filter((i) => i.severity !== 'INFORMATIONAL')
  const notes = incidents.filter((i) => i.severity === 'INFORMATIONAL')
  const v = verdict(status, counts, incidents)
  const age = ageText(sources.find((s) => s.name === 'checks')?.lastSeenAt ?? checkedAt, checkedAt)

  return (
    <div className="shift">
      <div className="log">
        <header className="log-head">
          <h1 className={`verdict ${status.toLowerCase()}`}>{v.title}</h1>
          {v.sub && <p className="verdict-sub">{v.sub}</p>}
          <div className="lage-strip" aria-label="Lage kurz">
            <span><b className={counts.problem > 0 ? 'bad' : ''}>{counts.problem}</b> gestört</span>
            <span><b className={counts.uncertain > 0 ? 'warn' : ''}>{counts.uncertain}</b> unklar</span>
            <span><b>{counts.ok}</b> <span title="In Ordnung">ok</span></span>
            <span><b>{counts.stopped}</b> gestoppt</span>
          </div>
          <span className="stamp"><span className="nw">Stand <b>{age ?? clock(checkedAt)}</b></span></span>
        </header>

        {needsYou.length > 0 && (
          <section aria-labelledby="open-h">
            <h2 id="open-h" className="sec">Offen</h2>
            {needsYou.map((inc) => (
              <IncidentRow key={`${inc.kind}-${inc.name}`} inc={inc} checkedAt={checkedAt} onShowDienste={onShowDienste} onShowLaufwerke={onShowLaufwerke} />
            ))}
          </section>
        )}
        {notes.map((inc) => <NoteRow key={`${inc.kind}-${inc.name}`} inc={inc} />)}

        <h2 className="sec">Sieben Tage</h2>
        <Lanes lanes={dayLanes(recentOutages, needsYou, checkedAt, laneDays(recentOutages, checkedAt))} checkedAt={checkedAt} />
        {recentOutages.length === 0
          ? <p className="hint quiet">Keine Unterbrechung über der Alarmschwelle.</p>
          : <ul className="pasts">{pastRows(recentOutages, report.outageGroups ?? []).map((r) => 'members' in r
            ? <PastGroup key={`g-${r.start}`} group={r} checkedAt={checkedAt} />
            : <PastOutage key={key(r)} outage={r} />)}</ul>}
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