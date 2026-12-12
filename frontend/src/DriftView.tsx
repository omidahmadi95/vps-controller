import { CircleCheck, CircleHelp, CircleMinus, OctagonAlert } from 'lucide-react'
import type { DriftItem, DriftReport, DriftVerdict, Expectation, Load } from './types'
import { Alert } from './state'
import { clock, dayLabel } from './load'

const TONE: Record<DriftVerdict, { tone: 'bad' | 'warn' | 'muted' | 'ok'; Icon: typeof CircleCheck }> = {
  MISSING: { tone: 'bad', Icon: OctagonAlert },
  UNEXPECTED: { tone: 'warn', Icon: CircleHelp },
  RULE_MISMATCH: { tone: 'warn', Icon: CircleHelp },
  STALE_RULE: { tone: 'muted', Icon: CircleMinus },
  ONLY_IN_RULE: { tone: 'muted', Icon: CircleMinus },
  OK: { tone: 'ok', Icon: CircleCheck },
}

const SAYS: Record<Expectation, string> = { ACTIVE: 'aktiv', PAUSED: 'pausiert', NONE: '—' }

function Row({ i }: { i: DriftItem }) {
  const { tone, Icon } = TONE[i.verdict]
  return (
    <tr>
      <td><span className={`chip ${tone}`}><Icon size={16} strokeWidth={1.5} aria-hidden="true" />{i.label}</span></td>
      <td><span className="mono">{i.container}</span>{i.agentName && <span className="hint drift-agent">{i.agentName}</span>}</td>
      <td data-label="Inventar">{SAYS[i.inventory]}</td>
      <td data-label="Alarmregel">{i.rule ? SAYS[i.rule] : 'unbekannt'}</td>
      <td data-label="Docker">{i.stateLabel}</td>
    </tr>
  )
}

function Table({ items, caption }: { items: DriftItem[]; caption: string }) {
  return (
    <table>
      <caption className="sr-only">{caption}</caption>
      <thead><tr><th>Befund</th><th>Container</th><th>Inventar</th><th>Alarmregel</th><th>Docker</th></tr></thead>
      <tbody>{items.map((i) => <Row key={i.container} i={i} />)}</tbody>
    </table>
  )
}

/**
 * Expected versus actual for the agent containers: the inventory's intent, the alert rule's expectation and
 * Docker's state side by side. Only disagreements are open; the agreeing rows stay one click away.
 */
export function DriftView({ load }: { load: Load<DriftReport> }) {
  if (load.kind === 'loading') return null
  if (load.kind === 'unreachable') return <section className="drift" aria-labelledby="drift-h"><h2 id="drift-h" className="sec">Soll gegen Ist</h2><Alert detail={load.detail} checkedAt={load.checkedAt} /></section>
  const { items, inventoryGeneratedAt, ruleSource } = load.report
  if (items.length === 0) return null
  const findings = items.filter((i) => i.verdict !== 'OK')
  const agree = items.length - findings.length
  return (
    <section className="drift" aria-labelledby="drift-h">
      <div className="drift-h">
        <h2 id="drift-h" className="sec">Soll gegen Ist</h2>
        <span className="hint">
          {findings.length === 0 ? `${agree} stimmen überein` : `${findings.length} ${findings.length === 1 ? 'Befund' : 'Befunde'} · ${agree} stimmen`}
          {inventoryGeneratedAt && ` · Inventar ${dayLabel(inventoryGeneratedAt).replace(/^(Heute|Gestern)$/, (d) => d.toLowerCase())} ${clock(inventoryGeneratedAt).slice(0, 5)}`}
          {ruleSource === 'UNAVAILABLE' && ' · Alarmregel nicht lesbar'}
        </span>
      </div>
      {findings.length > 0 && <div className="card scroll drift-table"><Table items={findings} caption="Abweichungen" /></div>}
      {agree > 0 && (
        <details className="drift-all">
          <summary>Alle {items.length} anzeigen</summary>
          <div className="card scroll drift-table"><Table items={items} caption="Alle Agenten-Container" /></div>
        </details>
      )}
    </section>
  )
}