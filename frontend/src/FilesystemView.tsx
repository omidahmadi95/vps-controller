import { useEffect, useState } from 'react'
import type { DirectoryReport, DockerDiskItem, DockerDiskReport, FilesystemReport, Load } from './types'
import { clock, daysUntilFull, loadDirectories, metricText, pct, sinceText, steadyTrend } from './load'
import { Alert } from './state'
import './system.css'

// Boot partitions are a few hundred MB: in GB they would read "0,0 GB von 0,1 GB".
const gb = (v: number) => (v > 0 && v < 0.5e6 ? '< 1 MB' : v < 1e9 ? `${Math.round(v / 1e6)} MB` : metricText('diskFreeBytes', v))
// Docker names anonymous volumes by a 64-hex id; 12 characters identify it as `docker volume ls` does.
const itemName = (name: string) => (/^[0-9a-f]{64}$/.test(name) ? `anonym ${name.slice(0, 12)}` : name)

function forecast(avail: number | null, perDay: number | null, swing: number | null | undefined): string {
  if (perDay == null) return ''
  if (!steadyTrend(perDay, swing)) return 'kein stetiger Trend (7 Tage)'
  const days = daysUntilFull(avail, perDay)
  if (days == null) return 'kein Zuwachs (7 Tage)'
  if (days < 1) return 'voll in < 1 Tag'
  return days > 365 ? 'voll in > 1 Jahr' : `voll in ~${Math.round(days)} Tagen`
}

const KIND = { images: 'Images', containers: 'Container', volumes: 'Volumes', buildCache: 'Build-Cache' } as const
const n = (v: number) => v.toLocaleString('de-CH')

function Top({ title, items, unit }: { title: string; items: DockerDiskItem[]; unit: string }) {
  if (items.length === 0) return null
  return (
    <div className="dd-top">
      <h3>{title}</h3>
      <ol>
        {items.map((i) => (
          <li key={i.name}>
            <span className="dd-name" title={i.name}>{itemName(i.name)}</span>
            <span className="dd-size">{gb(i.sizeBytes)}</span>
            <span className={i.users === 0 ? 'dd-use unused' : 'dd-use'}>{i.users === 0 ? 'unbenutzt' : `${n(i.users)} ${unit}`}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Where the space below the scanned root goes, one level at a time. Sizes only: the scan never reads files. */
function DirectoryTree() {
  const [path, setPath] = useState<string | null>(null)
  const [load, setLoad] = useState<Load<DirectoryReport>>({ kind: 'loading' })
  useEffect(() => {
    let live = true
    void loadDirectories(path).then((r) => { if (live) setLoad(r) })
    return () => { live = false }
  }, [path])
  if (load.kind === 'loading') return <section className="sys-host" aria-label="Ordner"><h2>Ordner</h2><div className="sys-loading" role="status"><span className="skel" /><span className="sr-only">Wird geladen</span></div></section>
  if (load.kind === 'unreachable') return <section className="sys-host" aria-labelledby="dir-h"><h2 id="dir-h">Ordner</h2><Alert detail={load.detail} checkedAt={load.checkedAt} /></section>
  const r = load.report
  // the trail from the scanned root down to the open directory, each step clickable
  const steps = r.path.slice(r.root.length).split('/').filter(Boolean)
    .reduce<string[]>((acc, s) => [...acc, `${acc[acc.length - 1]}/${s}`], [r.root])
  const share = (b: number) => (r.bytes > 0 ? Math.min(100, (b / r.bytes) * 100) : 0)
  return (
    <section className="sys-host dirs" aria-labelledby="dir-h">
      <h2 id="dir-h">Ordner <span className={r.stale ? 'warn' : undefined}>{r.scannedAt ? `erfasst ${sinceText(r.scannedAt, new Date(r.checkedAt))}` : 'Erfassungszeit unbekannt'}{r.stale && ' · veraltet'}</span></h2>
      <nav className="dir-trail" aria-label="Pfad">
        {steps.map((p, i) => i === steps.length - 1
          ? <span key={p} aria-current="location">{i === 0 ? p : p.slice(p.lastIndexOf('/') + 1)}</span>
          : <button type="button" key={p} onClick={() => setPath(p)}>{i === 0 ? p : p.slice(p.lastIndexOf('/') + 1)}</button>)}
        <b className="dir-total">{gb(r.bytes)}</b>
      </nav>
      <ul className="dir-list">
        {r.children.map((c) => {
          const body = <><span className="dd-name">{c.name}{c.hasChildren && '/'}</span><span className="dd-size">{gb(c.bytes)}</span><span className="cap-bar" aria-hidden="true"><i style={{ width: `${share(c.bytes)}%` }} /></span></>
          return <li key={c.path}>{c.hasChildren ? <button type="button" onClick={() => setPath(c.path)}>{body}</button> : <div>{body}</div>}</li>
        })}
        {r.restBytes > 0 && <li className="dir-rest"><div><span className="dd-name">Dateien und kleine Ordner</span><span className="dd-size">{gb(r.restBytes)}</span><span className="cap-bar" aria-hidden="true"><i style={{ width: `${share(r.restBytes)}%` }} /></span></div></li>}
      </ul>
    </section>
  )
}

/** Where Docker's share of the disk goes, and what of it would be freed. */
function DockerDisk({ load }: { load: Load<DockerDiskReport> }) {
  if (load.kind === 'loading') return <section className="sys-host" aria-label="Docker"><h2>Docker</h2><div className="sys-loading" role="status"><span className="skel" /><span className="sr-only">Wird gemessen</span></div></section>
  if (load.kind === 'unreachable') return <section className="sys-host" aria-labelledby="dd-h"><h2 id="dd-h">Docker</h2><Alert detail={load.detail} checkedAt={load.checkedAt} /></section>
  const { kinds, images, volumes, measuredAt } = load.report
  const known = kinds.filter((k) => k.sizeBytes != null && (k.key !== 'buildCache' || (k.count ?? 0) > 0))
  const total = known.reduce((s, k) => s + (k.sizeBytes ?? 0), 0)
  const free = known.reduce((s, k) => s + (k.reclaimableBytes ?? 0), 0)
  return (
    <section className="sys-host dd" aria-labelledby="dd-h">
      <h2 id="dd-h">Docker <span>gemessen {clock(measuredAt).slice(0, 5)}</span></h2>
      <p className="dd-verdict"><b>{gb(total)}</b> belegt · <b>{gb(free)}</b> freigebbar</p>
      <dl className="sys-capacity fs-list">
        {known.map((k) => (
          <div key={k.key}>
            <dt><span className="fs-mount">{KIND[k.key] ?? k.key}</span>
              {k.count != null && <span className="cap-free">{k.active != null ? `${n(k.active)} von ${n(k.count)} in Benutzung` : n(k.count)}</span>}</dt>
            <dd>
              <span>{gb(k.sizeBytes ?? 0)}</span>
              <span className="cap-free">{k.reclaimableBytes != null ? `${gb(k.reclaimableBytes)} freigebbar` : ''}</span>
              {/* the bar is the reclaimable part of this kind, neutral like every capacity bar */}
              <span className="cap-bar" aria-hidden="true"><i style={{ width: `${k.sizeBytes && k.reclaimableBytes != null ? Math.min(100, (k.reclaimableBytes / k.sizeBytes) * 100) : 0}%` }} /></span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="dd-tops">
        <Top title="Grösste Images, eigene Schichten" items={images} unit="Container" />
        <Top title="Grösste Volumes" items={volumes} unit="Container" />
      </div>
    </section>
  )
}

export function FilesystemView({ load, docker }: { load: Load<FilesystemReport>; docker?: Load<DockerDiskReport> }) {
  const report = load.kind === 'ok' ? load.report : null
  return (
    <div className="sys">
      <div className="sys-toolbar">
        <span className="sys-source">Prometheus{report ? ` · Abfrage ${sinceText(report.checkedAt, new Date(report.checkedAt))}` : ''}</span>
      </div>
      {load.kind === 'loading' ? <div className="sys-loading" role="status"><span className="skel" /><span className="sr-only">Wird geladen</span></div>
        : load.kind === 'unreachable' ? <Alert detail={load.detail} checkedAt={load.checkedAt} />
          : report && (report.filesystems.length === 0 ? <p className="hint">Prometheus meldet keine Laufwerke.</p> : (
            <section className="sys-host" aria-label="Laufwerke">
              <dl className="sys-capacity fs-list">
                {report.filesystems.map((f) => {
                  const used = f.sizeBytes != null && f.availBytes != null ? f.sizeBytes - f.availBytes : null
                  // Capacity is context, not state: neutral bar, no invented threshold.
                  const share = used != null && f.sizeBytes ? Math.min(100, Math.max(0, (used / f.sizeBytes) * 100)) : null
                  return (
                    <div key={f.mountpoint}>
                      <dt><span className="fs-mount">{f.mountpoint}</span>
                        {f.inodesUsedPercent != null && <span className="cap-free">Inodes {pct(f.inodesUsedPercent)} belegt</span>}
                        {f.readonly && <span className="chip bad">Schreibgeschützt</span>}
                        {f.deviceError && <span className="chip bad">Gerätefehler</span>}</dt>
                      <dd>
                        <span>{used == null || f.sizeBytes == null ? <span aria-label="Nicht verfügbar">—</span> : `${gb(used)} von ${gb(f.sizeBytes)}`}</span>
                        <span className="cap-free">{[f.availBytes != null ? `${gb(f.availBytes)} frei` : '', forecast(f.availBytes, f.availBytesPerDay, f.availSwingBytes)].filter(Boolean).join(' · ')}</span>
                        <span className="cap-bar" aria-hidden="true"><i style={{ width: `${share ?? 0}%` }} /></span>
                      </dd>
                    </div>
                  )
                })}
              </dl>
            </section>
          ))}
      {docker && <DockerDisk load={docker} />}
      <DirectoryTree />
    </div>
  )
}