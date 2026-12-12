import type { ContainerReport, ContainerView, Load } from './types'
import { groupStacks } from './load'
import { Alert, Skeleton, StateChip } from './state'

const COLS = ['Zustand', 'Container', 'Image']

/** The stack header states the worst thing in it, or that it is simply switched off. */
function summary(items: ContainerView[]) {
  const bad = items.filter((c) => c.state === 'DEGRADED' || c.state === 'UNREACHABLE').length
  const unknown = items.filter((c) => c.state === 'UNKNOWN').length
  const running = items.filter((c) => c.state === 'RUNNING').length
  if (bad > 0) return { tone: 'bad' as const, text: bad === 1 ? '1 gestört' : `${bad} gestört` }
  if (unknown > 0) return { tone: 'warn' as const, text: unknown === 1 ? '1 unklar' : `${unknown} unklar` }
  if (running === 0) return { tone: 'muted' as const, text: `${items.length} gestoppt` }
  return { tone: 'ok' as const, text: running === 1 ? '1 läuft' : `${running} laufen` }
}

export function ContainersView({ load }: { load: Load<ContainerReport> }) {
  if (load.kind === 'loading') return <Skeleton cols={COLS} />
  if (load.kind === 'unreachable') return <Alert detail={load.detail} checkedAt={load.checkedAt} />
  const { containers } = load.report
  if (containers.length === 0) return <p className="empty">Keine Container</p>

  const groups = groupStacks(containers)
  return (
    <>
      <p className="page-h" style={{ margin: '0 0 16px' }}>
        <span className="sub">{containers.length} Container · {groups.length} Stacks</span>
      </p>
      {groups.map(({ stack, items }) => {
        const s = summary(items)
        return (
          <details className="card stack" key={stack} open={s.tone === 'bad' || s.tone === 'warn'}>
            <summary>
              <span className={`chev`} aria-hidden="true">›</span>
              <b>{stack}</b>
              <span className={`chip ${s.tone}`}>{s.text}</span>
            </summary>
            <div className="scroll">
              <table>
                <tbody>
                  {items.map((c) => (
                    <tr key={c.name} className={c.label === 'Gestört' || c.label === 'Nicht erreichbar' ? 'row-bad' : c.label === 'Unbekannt' ? 'row-warn' : ''}>
                      <td style={{ width: 1 }}><StateChip state={c.state} label={c.label} /></td>
                      <td>
                        <span className="name">
                          <span className="title">{c.name}</span>
                          {/* detail on the phone too: the cause is why he opens the app */}
                          <span className="hostname">{c.detail}</span>
                        </span>
                      </td>
                      <td className="hide-sm"><span className="hostname">{c.image}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )
      })}
      <p className="foot-note">Ein Stack ist die Compose-Gruppe aus dem Docker-Label. Container ohne Label stehen unter «Ohne Stack».</p>
    </>
  )
}
