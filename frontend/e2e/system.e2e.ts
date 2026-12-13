import { expect, test, type Page } from '@playwright/test'

// Synthetic data only: this repository is public.
const checkedAt = '2026-11-30T12:00:00Z'
const end = Date.parse(checkedAt) / 1000
const run = (n: number, v: (i: number) => number, endOffset = 0) =>
  Array.from({ length: n }, (_, i) => [end - endOffset - (n - 1 - i) * 300, v(i)])

const full = {
  checkedAt,
  host: {
    diskTotalBytes: 100e9, memoryTotalBytes: 8e9, swapTotalBytes: 2e9, cpuCores: 4,
    uptimeSeconds: 172800, networkRxBytesPerSecond: 0, networkTxBytesPerSecond: null,
    diskReadBytesPerSecond: 2e6, diskWriteBytesPerSecond: 1e6,
    load5: 0.36, load15: 0.21, cpuIoWaitPercent: 1.2, inodesUsedPercent: 15,
  },
  series: {
    diskFreeBytes: run(288, () => 12_300_000_000),
    memoryAvailableBytes: run(288, () => 2_100_000_000),
    cpuPercent: [...run(100, (i) => i % 30, 50_000), ...run(150, (i) => 10 + (i % 5))],
    load1: run(288, () => 0.42),
    swapUsedPercent: run(288, () => 68.5),
    cpuStealPercent: run(288, () => 7.7),
  },
}

const containers = {
  checkedAt,
  containers: [
    { name: 'billing-api-1', image: 'app:1', state: 'DEGRADED', label: 'Gestört', detail: 'Hart beendet per SIGKILL (Exit 137)', stack: 'billing' },
    { name: 'billing-db-1', image: 'postgres:17-alpine', state: 'RUNNING', label: 'Läuft', detail: 'Health-Check ok', stack: 'billing' },
    { name: 'web-1', image: 'nginx', state: 'RUNNING', label: 'Läuft', detail: 'Kein Health-Check definiert', stack: 'web' },
  ],
}

async function open(page: Page, system: { status: number; json: object }) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('503')) errors.push(m.text()) })
  await page.route('**/api/overview', (r) => r.fulfill({ json: { checkedAt, status: 'CALM', counts: { problem: 0, uncertain: 0, ok: 1, stopped: 0, paused: 0 }, incidents: [], sources: [], recentOutages: [] } }))
  await page.route('**/api/system*', (r) => r.fulfill(system))
  await page.route('**/api/drift', (r) => r.fulfill({ json: { checkedAt, inventoryGeneratedAt: null, ruleSource: 'NOT_CONFIGURED', items: [] } }))
  await page.goto('/')
  await nav(page, 'System').click()
  return errors
}

const noHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

const nav = (page: Page, name: string) =>
  page.locator('.nav button, .tabbar button', { hasText: name }).filter({ visible: true })

test('System: sechs Werte, eine 24-h-Kurve mit offener Lücke, Wechsel per Tastatur', async ({ page }) => {
  const errors = await open(page, { status: 200, json: full })
  await expect(page.getByRole('button', { name: /Disk frei \(\/\).*12,3 GB/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Last \(1 min\).*0,42/ })).toBeVisible()
  await expect(page.locator('.metric', { hasText: 'Disk frei' })).toContainText('von 100,0 GB · 87,7 % belegt')
  await expect(page.locator('.sys-host dl > div', { hasText: 'Empfang' })).toContainText('0,00 MB/s')
  await expect(page.locator('.sys-host dl > div', { hasText: 'Versand' })).toContainText('—')
  // the canvas carries no text, so the caption is the reading for a screen reader
  await expect(page.locator('.plot figcaption')).toHaveText(/^CPU belegt, letzte 24 Stunden/)
  await expect(page.locator('.plot canvas').first()).toBeVisible()
  expect(await noHorizontalOverflow(page)).toBe(true)
  // shortcut: focus set directly, because WebKit skips buttons on Tab unless the OS keyboard-navigation setting is on
  await page.getByRole('button', { name: /RAM verfügbar/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: /RAM verfügbar/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.plot figcaption')).toHaveText(/^RAM verfügbar, letzte 24 Stunden/)
  expect(errors).toEqual([])
})

/** The most-drawn opaque colour on the canvas: the line, because it covers the most pixels. */
const lineColour = (page: Page) => page.evaluate(() => {
  const c = document.querySelector('.plot canvas') as HTMLCanvasElement
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
  const seen = new Map<string, number>()
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 200) {
      const k = `${d[i]},${d[i + 1]},${d[i + 2]}`
      seen.set(k, (seen.get(k) ?? 0) + 1)
    }
  }
  return [...seen.entries()].sort((a, b) => b[1] - a[1])[0][0]
})

test('System: die Kurve folgt dem Farbschema, nicht dem Startzustand', async ({ page }) => {
  // uPlot draws into canvas pixels, so a theme switch has to rebuild the chart; otherwise the dark
  // grey line stays on the light background at about 1.9:1.
  await page.emulateMedia({ colorScheme: 'dark' })
  const errors = await open(page, { status: 200, json: full })
  await expect(page.locator('.plot canvas').first()).toBeVisible()
  const inDark = await lineColour(page)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.waitForTimeout(400)
  const inLight = await lineColour(page)
  expect(inLight).not.toBe(inDark)
  expect(errors).toEqual([])
})

test('System: ohne Zeigen steht der letzte Messwert da, nicht «keine Daten»', async ({ page }) => {
  const errors = await open(page, { status: 200, json: full })
  await expect(page.locator('.plot canvas').first()).toBeVisible()
  // the pointer is away almost always; the legend must still read as a measurement
  await expect(page.locator('.plot .u-legend')).not.toContainText('keine Daten')
  await expect(page.locator('.plot .u-legend .u-value').last()).toHaveText(/%$/)
  expect(errors).toEqual([])
})

test('System: die sechs Werte haben Innenabstand und Trennlinien', async ({ page }) => {
  const errors = await open(page, { status: 200, json: full })
  await expect(page.locator('.metric').first()).toBeVisible()
  // 0px was the bug: the readings sat flush against the card edge. 16 wide, 12 compact on a phone.
  const pad = parseFloat(await page.locator('.metric').first().evaluate((el) => getComputedStyle(el).paddingLeft))
  expect(pad).toBeGreaterThanOrEqual(12)
  // The separators are the 1px grid gaps, which stay correct for any number of columns and rows — the
  // border-left rules they replaced only ever worked for one row of four.
  const figs = await page.locator('.sys-readings').evaluate((el) => {
    const css = getComputedStyle(el)
    return { gap: css.gap || css.columnGap, background: css.backgroundColor }
  })
  expect(figs.gap).toBe('1px')
  expect(figs.background).not.toBe('rgba(0, 0, 0, 0)')
  expect(errors).toEqual([])
})

test('System: Swap und Steal stehen als Prozent da, nicht als Gigabyte', async ({ page }) => {
  const errors = await open(page, { status: 200, json: full })
  // metricText scaled everything that is not CPU or load by 1e9, which would print these two as "0,0 GB".
  const swap = page.locator('.metric', { hasText: 'Swap belegt' })
  const steal = page.locator('.metric', { hasText: 'CPU-Steal' })
  await expect(swap).toContainText('68,5 %')
  await expect(steal).toContainText('7,7 %')
  expect(errors).toEqual([])
})

test('System: ein Tippen liest den Wert ab, wo es keinen Zeiger gibt', async ({ page, hasTouch }) => {
  // A finger never hovers. Without a touchend handler uPlot's cursor never moves and the chart is a picture.
  test.skip(!hasTouch, 'nur für Touch-Geräte')
  const errors = await open(page, { status: 200, json: full })
  const canvas = page.locator('.plot canvas').first()
  await expect(canvas).toBeVisible()
  const time = () => page.locator('.plot .u-legend .u-value').first().innerText()
  const before = await time()
  // A phone may need to scroll past the readings before the chart is tappable.
  const over = page.locator('.plot .u-over')
  await over.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await over.tap()
  await expect.poll(time).not.toBe(before)
  expect(errors).toEqual([])
})

test('System: Zeigen liest den Wert an dieser Stelle ab', async ({ page }) => {
  const errors = await open(page, { status: 200, json: full })
  const over = page.locator('.plot .u-over')
  await expect(over).toBeVisible()
  const box = (await over.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
  // the legend is the payoff of the chart library: a number for the moment under the pointer
  await expect(page.locator('.plot .u-legend')).toContainText('CPU belegt')
  await expect(page.locator('.plot .u-legend .u-value').last()).toHaveText(/%|keine Daten/)
  expect(errors).toEqual([])
})

test('System: veraltete und leere Reihen sind Unbekannt', async ({ page }) => {
  const errors = await open(page, { status: 200, json: { checkedAt, series: { ...full.series, load1: run(20, () => 9.99, 3600), cpuPercent: [] } } })
  await expect(page.locator('.metric').getByText('Unbekannt', { exact: true })).toHaveCount(2)
  await expect(page.getByText('9,99')).toHaveCount(0)
  await expect(page.getByText('Keine Messwerte in den letzten 24 Stunden')).toBeVisible()
  expect(await noHorizontalOverflow(page)).toBe(true)
  expect(errors).toEqual([])
})

test('System: Quelle weg ist ein Alarm, keine Zahlen', async ({ page }) => {
  const errors = await open(page, { status: 503, json: { title: 'Service Unavailable', status: 503, detail: 'Metrikquelle nicht erreichbar' } })
  await expect(page.getByRole('alert')).toContainText('Metrikquelle nicht erreichbar')
  await expect(page.getByText('GB')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('System: ein Zeitraum für alle Metriken, späte Antworten überschreiben ihn nicht', async ({ page }) => {
  await open(page, { status: 200, json: full })
  await expect(page.locator('.metric').first()).toBeVisible()
  let release: () => void = () => {}
  const waiting = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/api/system?range=1h', async (route) => {
    await waiting
    await route.fulfill({ json: { ...full, series: { ...full.series, cpuPercent: run(10, () => 99) } } })
  })
  await page.route('**/api/system?range=7d', (route) => route.fulfill({ json: full }))
  const firstRequest = page.waitForRequest('**/api/system?range=1h')
  await page.getByRole('button', { name: '1 h', exact: true }).click()
  await firstRequest
  await page.getByRole('button', { name: '7 Tage', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'CPU belegt · 7 Tage' })).toBeVisible()
  const lateResponse = page.waitForResponse('**/api/system?range=1h')
  release()
  await lateResponse
  await expect(page.locator('.metric', { hasText: 'CPU belegt' })).toContainText('14,0 %')
  await expect(page.getByRole('button', { name: '7 Tage', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: /RAM verfügbar/ }).click()
  await expect(page.getByRole('heading', { name: 'RAM verfügbar · 7 Tage' })).toBeVisible()
  await expect(page.locator('.plot figcaption')).toContainText('letzte 7 Tage')
  await expect(page.locator('.sys-stats')).toContainText('Mittel')
  const controls = await page.locator('.sys-ranges button, .sys-readings button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
  expect(controls.every((height) => height >= 44)).toBe(true)
  expect(await noHorizontalOverflow(page)).toBe(true)
})

test('System: aktiver Zeitraum wird nach 30 Sekunden erneut geladen', async ({ page }) => {
  await page.clock.install()
  await open(page, { status: 200, json: full })
  await page.getByRole('button', { name: '6 h', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'CPU belegt · 6 h' })).toBeVisible()
  const refresh = page.waitForRequest('**/api/system?range=6h')
  await page.clock.fastForward(30_000)
  await refresh
})

test('Stacks: ein Container-Name ergibt einen Stack, der schlechteste Zustand öffnet ihn', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.route('**/api/overview', (r) => r.fulfill({ json: { checkedAt, status: 'CALM', counts: { problem: 0, uncertain: 0, ok: 1, stopped: 0, paused: 0 }, incidents: [], sources: [], recentOutages: [] } }))
  await page.route('**/api/containers', (r) => r.fulfill({ json: containers }))
  await page.route('**/api/drift', (r) => r.fulfill({ json: { checkedAt, inventoryGeneratedAt: null, ruleSource: 'NOT_CONFIGURED', items: [] } }))
  await page.goto('/')
  await nav(page, 'Stacks').click()
  // the Compose label keeps one project together: 3 containers in 2 stacks, not 3
  await expect(page.getByText('2 von 2 Stacks · 3 Container insgesamt')).toBeVisible()
  const bad = page.locator('details.stack', { hasText: 'billing' }).first()
  await expect(bad).toHaveJSProperty('open', true)
  await expect(page.getByText('Hart beendet per SIGKILL (Exit 137)')).toBeVisible()
  expect(await noHorizontalOverflow(page)).toBe(true)
  expect(errors).toEqual([])
})
// Synthetic size scan below /data: apps opens a level, www has nothing listed below it.
const dirs = (path: string | null) => path === '/data/apps'
  ? { checkedAt, scannedAt: checkedAt, stale: false, root: '/data', path: '/data/apps', bytes: 30e9, restBytes: 1e9, children: [
    { path: '/data/apps/billing', name: 'billing', bytes: 29e9, hasChildren: false }] }
  : { checkedAt, scannedAt: '2026-11-28T06:00:00Z', stale: true, root: '/data', path: '/data', bytes: 32e9, restBytes: 0.5e9, children: [
    { path: '/data/apps', name: 'apps', bytes: 30e9, hasChildren: true }, { path: '/data/www', name: 'www', bytes: 1.5e9, hasChildren: false }] }

// Synthetic /api/docker-disk: images 35 GB (5 GB unused), volumes 5 GB, no build cache recorded.
const dockerDisk = { measuredAt: checkedAt, kinds: [
  { key: 'images', count: 45, active: 41, sizeBytes: 35e9, reclaimableBytes: 5e9 },
  { key: 'containers', count: 72, active: 57, sizeBytes: 0.1e9, reclaimableBytes: 0.1e6 },
  { key: 'volumes', count: 44, active: 23, sizeBytes: 4.9e9, reclaimableBytes: 1e9 },
  { key: 'buildCache', count: null, active: null, sizeBytes: null, reclaimableBytes: null },
], images: [{ name: 'billing:2', sizeBytes: 2.1e9, users: 1 }, { name: 'web:1', sizeBytes: 0.4e9, users: 0 }],
volumes: [{ name: 'billing_db', sizeBytes: 3e9, users: 1 }, { name: 'old_cache', sizeBytes: 0.9e9, users: 0 }, { name: 'ab'.repeat(32), sizeBytes: 1e5, users: 0 }] }
test('Laufwerke: belegt von gesamt, Prognose nur bei schrumpfendem Platz, unbekannt bleibt leer', async ({ page }) => {
  const errors = await open(page, { status: 200, json: full })
  await expect(page.getByRole('link', { name: 'Hostinger' })).toHaveAttribute('href', 'https://panel.example.org/vps')
  await page.route('**/api/filesystems', (r) => r.fulfill({ json: { checkedAt, filesystems: [
    { mountpoint: '/', sizeBytes: 100e9, availBytes: 10e9, inodesUsedPercent: 15, availBytesPerDay: -1e9, availSwingBytes: 7e9 },
    { mountpoint: '/boot', sizeBytes: 1e9, availBytes: 0.7e9, inodesUsedPercent: null, availBytesPerDay: 2e6, availSwingBytes: 0 },
    { mountpoint: '/var', sizeBytes: 50e9, availBytes: 20e9, inodesUsedPercent: null, availBytesPerDay: -1e8, availSwingBytes: 8e9 },
    { mountpoint: '/data', sizeBytes: 50e9, availBytes: null, inodesUsedPercent: null, availBytesPerDay: null, readonly: true },
  ] } }))
  await page.route('**/api/docker-disk', (r) => r.fulfill({ json: dockerDisk }))
  await page.route('**/api/directories*', (r) => r.fulfill({ json: dirs(new URL(r.request().url()).searchParams.get('path')) }))
  await nav(page, 'Laufwerke').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Laufwerke' })).toBeVisible()
  const row = (m: string) => page.locator('.fs-list > div').filter({ has: page.locator('.fs-mount', { hasText: new RegExp(`^${m}$`) }) })
  await expect(row('/')).toContainText('90,0 GB von 100,0 GB')
  await expect(row('/')).toContainText('10,0 GB frei · voll in ~10 Tagen')
  await expect(row('/')).toContainText('Inodes 15,0 % belegt')
  await expect(row('/var')).toContainText('kein stetiger Trend')
  await expect(row('/boot')).toContainText('300 MB von 1,0 GB')
  await expect(row('/boot')).toContainText('kein Zuwachs')
  await expect(row('/data')).toContainText('—')
  await expect(row('/data').locator('.chip.bad')).toHaveText('Schreibgeschützt')
  await expect(row('/').locator('.chip')).toHaveCount(0)
  // Docker: what is in use, what would be freed, the largest single items
  const dd = page.locator('section.dd')
  await expect(dd.locator('.dd-verdict')).toHaveText('40,0 GB belegt · 6,0 GB freigebbar')
  await expect(row('Images')).toContainText('41 von 45 in Benutzung')
  await expect(row('Images')).toContainText('5,0 GB freigebbar')
  await expect(row('Build-Cache')).toHaveCount(0)
  await expect(dd.locator('.dd-top').first().locator('li').first()).toContainText('billing:2')
  await expect(dd.locator('.dd-top').last().locator('li').nth(1)).toContainText('unbenutzt')
  // Ordner: the stale scan says so, a row with children opens the next level, the trail leads back
  const tree = page.locator('section.dirs')
  await expect(tree.locator('h2')).toContainText('veraltet')
  await expect(tree.locator('.dir-list li')).toHaveCount(3)
  await expect(tree.locator('.dir-rest')).toContainText('500 MB')
  await expect(tree.locator('.dir-list li').nth(1).locator('button')).toHaveCount(0)
  await tree.getByRole('button', { name: /apps\// }).click()
  await expect(tree.locator('[aria-current=location]')).toHaveText('apps')
  await expect(tree.locator('.dir-list li').first()).toContainText('billing')
  await tree.getByRole('button', { name: '/data' }).click()
  await expect(tree.locator('[aria-current=location]')).toHaveText('/data')
  await expect(dd.locator('.dd-top').last().locator('li').last()).toContainText(`anonym ${'ab'.repeat(6)}< 1 MB`)
  expect(await noHorizontalOverflow(page)).toBe(true)
  expect(errors).toEqual([])
})

test('Laufwerke: Docker nicht lesbar ist ein Hinweis, die Laufwerke bleiben', async ({ page }) => {
  await open(page, { status: 200, json: full })
  await page.route('**/api/filesystems', (r) => r.fulfill({ json: { checkedAt, filesystems: [
    { mountpoint: '/', sizeBytes: 100e9, availBytes: 10e9, inodesUsedPercent: 15, availBytesPerDay: null },
  ] } }))
  await page.route('**/api/directories*', (r) => r.fulfill({ json: dirs(null) }))
  await page.route('**/api/docker-disk', (r) => r.fulfill({ status: 503, json: { detail: 'Docker-Speicherbelegung nicht lesbar: 403', checkedAt } }))
  await nav(page, 'Laufwerke').click()
  await expect(page.locator('.fs-mount', { hasText: /^\/$/ })).toBeVisible()
  await expect(page.locator('section.sys-host [role=alert]')).toContainText('Docker-Speicherbelegung nicht lesbar')
})