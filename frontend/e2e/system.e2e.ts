import { expect, test, type Page } from '@playwright/test'

// Synthetic data only: this repository is public.
const checkedAt = '2026-11-30T12:00:00Z'
const end = Date.parse(checkedAt) / 1000
const run = (n: number, v: (i: number) => number, endOffset = 0) =>
  Array.from({ length: n }, (_, i) => [end - endOffset - (n - 1 - i) * 300, v(i)])

const full = {
  checkedAt,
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
  await page.route('**/api/system', (r) => r.fulfill(system))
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
  // wait for the loaded state: the skeleton also renders .figs and is replaced right after
  await expect(page.locator('.metric').first()).toBeVisible()
  // 0px was the bug: the readings sat flush against the card edge. 16 wide, 12 compact on a phone.
  const pad = parseFloat(await page.locator('.metric').first().evaluate((el) => getComputedStyle(el).paddingLeft))
  expect(pad).toBeGreaterThanOrEqual(12)
  // The separators are the 1px grid gaps, which stay correct for any number of columns and rows — the
  // border-left rules they replaced only ever worked for one row of four.
  const figs = await page.locator('.figs').evaluate((el) => {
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
  const steal = page.locator('.metric', { hasText: 'CPU gestohlen' })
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
  const box = (await canvas.boundingBox())!
  // One frame can still be lost to uPlot's own touchend clean-up, so tap a few times. A handler that never
  // fires — the original bug — fails anyway; the legend only ever changes if a tap is actually read.
  await expect(async () => {
    await page.touchscreen.tap(box.x + box.width * 0.3, box.y + box.height * 0.5)
    expect(await time()).not.toBe(before)
  }).toPass({ timeout: 8000 })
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
  await expect(page.getByText('Unbekannt')).toHaveCount(2)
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

test('Stacks: ein Container-Name ergibt einen Stack, der schlechteste Zustand öffnet ihn', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.route('**/api/overview', (r) => r.fulfill({ json: { checkedAt, status: 'CALM', counts: { problem: 0, uncertain: 0, ok: 1, stopped: 0, paused: 0 }, incidents: [], sources: [], recentOutages: [] } }))
  await page.route('**/api/containers', (r) => r.fulfill({ json: containers }))
  await page.goto('/')
  await nav(page, 'Stacks').click()
  // the Compose label keeps one project together: 3 containers in 2 stacks, not 3
  await expect(page.getByText('3 Container · 2 Stacks')).toBeVisible()
  const bad = page.locator('details.stack', { hasText: 'billing' }).first()
  await expect(bad).toHaveJSProperty('open', true)
  await expect(page.getByText('Hart beendet per SIGKILL (Exit 137)')).toBeVisible()
  expect(await noHorizontalOverflow(page)).toBe(true)
  expect(errors).toEqual([])
})
