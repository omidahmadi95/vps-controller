import type { ContainerReport, ContainerView, Load } from './types'
import { CONTAINER_ORDER, groupStacks } from './load'
import { Alert, Skeleton, StateChip } from './state'

const COLS = ['Zustand', 'Container', 'Image']

/** Counts for one stack header: the worst label decides the tone, the rest just count. */
function summary(items: ContainerView[]) {
  const worst = CONTAINER_ORDER.find((label) => items.some((c) => c.label === label)) ?? 'Läuft'
  const tone = worst === 'Gestört' || worst === 'Nicht erreichbar' ? 'bad' : worst === 'Unbekannt' ? 'warn' : 'ok'
  const running = items.filter((c) => c.state === 'RUNNING').length
  return { worst, tone, running }
}

export function ContainersView({ load }: { load: Load<ContainerReport> }) {
  if (load.kind === 'loading') return <Skeleton cols={COLS} />
  if (load.kind === 'unreachable') return <Alert detail={load.detail} checkedAt={load.checkedAt} />
  const { containers } = load.report
  if (containers.length === 0) return <p className="empty">Keine Container</p>

  const groups = groupStacks(containers, CONTAINER_ORDER)
  return (
    <>
      <p className="page-h" style={{ margin: '0 0 16px' }}>
        <span className="sub">{containers.length} Container · {groups.length} Stacks</span>
      </p>
      {groups.map(({ stack, items }) => {
        const s = summary(items)
        return (
          <details className="card stack" key={stack} open={s.tone !== 'ok'}>
            <summary>
              <span className={`chev`} aria-hidden="true">›</span>
              <b>{stack}</b>
              <span className={`chip ${s.tone}`}>{s.tone === 'ok' ? `${s.running} laufen` : s.worst}</span>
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
      <p className="foot-note">Ein Stack ist die Compose-Gruppe, abgeleitet aus dem Container-Namen. Ein Agent zählt als ein Eintrag, auch wenn er aus Gateway und TLS-Sidecar besteht.</p>
    </>
  )
}
