import { expect, test, type Page } from '@playwright/test'

// Synthetic data only: this repository is public.
const checkedAt = '2026-11-28T07:12:04Z'
const sources = [
  { name: 'checks', state: 'OK', label: 'Aktuell', lastSeenAt: checkedAt },
  { name: 'containers', state: 'OK', label: 'Aktuell', lastSeenAt: checkedAt },
  { name: 'heartbeat', state: 'OK', label: 'Aktuell', lastSeenAt: checkedAt },
]

const reports = {
  problem: {
    checkedAt, sources, status: 'PROBLEM', counts: { problem: 1, uncertain: 0, ok: 11, stopped: 2, paused: 0 },
    incidents: [{ kind: 'CHECK', severity: 'PROBLEM', name: 'api.example.org', state: 'DOWN', label: 'Ausgefallen',
      since: '2026-11-28T07:08:31Z', detail: 'HTTP 503 (erwartet 200-399)', checkId: 7 }],
    recentOutages: [{ checkId: 7, name: 'api.example.org', start: '2026-11-27T04:33:54Z', end: '2026-11-27T04:35:55Z',
      durationSeconds: 121, failures: 2 }],
  },
  calm: {
    checkedAt, sources, status: 'CALM', counts: { problem: 0, uncertain: 0, ok: 12, stopped: 2, paused: 0 },
    incidents: [], recentOutages: [],
  },
  dockerGone: {
    checkedAt, status: 'UNCERTAIN', counts: { problem: 0, uncertain: 1, ok: 9, stopped: 0, paused: 0 },
    sources: [sources[0], { name: 'containers', state: 'UNREACHABLE', label: 'Nicht erreichbar', lastSeenAt: null }, sources[2]],
    incidents: [{ kind: 'SOURCE', severity: 'UNCERTAIN', name: 'Container', state: 'UNREACHABLE', label: 'Nicht erreichbar',
      since: null, detail: null, checkId: null }],
    recentOutages: [],
  },
  staleExpectation: {
    // A decommissioned container whose alert rule still expects it: shown, but not counted as an outage.
    checkedAt, sources, status: 'CALM', counts: { problem: 0, uncertain: 0, ok: 12, stopped: 3, paused: 0 },
    incidents: [{ kind: 'ALERT', severity: 'INFORMATIONAL', name: 'AgentContainerDown', state: 'STALE_EXPECTATION',
      label: 'Erwartung veraltet', since: '2026-11-27T20:39:31Z',
      detail: 'Agent-Container agent-reporting laeuft nicht (gestoppt/entfernt). Feuert seit über 24 h, der Eintrag ist vermutlich nicht mehr gewollt.',
      checkId: null }],
    recentOutages: [],
  },
  degradedContainer: {
    checkedAt, sources, status: 'PROBLEM', counts: { problem: 1, uncertain: 0, ok: 4, stopped: 0, paused: 0 },
    incidents: [{ kind: 'CONTAINER', severity: 'PROBLEM', name: 'worker.example.org', state: 'DEGRADED', label: 'Gestört',
      since: null, detail: 'Hart beendet per SIGKILL (Exit 137): OOM oder Stop-Timeout', checkId: null }],
    recentOutages: [],
  },
}

async function open(page: Page, report: object) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.route('**/api/overview', (r) => r.fulfill({ json: report }))
  await page.route('**/api/checks', (r) => r.fulfill({ json: { checkedAt, checks: [] } }))
  await page.route('**/api/checks/*/history*', (r) => r.fulfill({ json: { checkId: 0, from: checkedAt, to: checkedAt, buckets: [] } }))
  await page.route('**/api/containers', (r) => r.fulfill({ json: { checkedAt, containers: [] } }))
  await page.goto('/')
  return errors
}

const noHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

// The sidebar exists on desktop, the tab bar on the phone; only one of them is visible per project.
const nav = (page: Page, name: string) =>
  page.locator('.nav button, .tabbar button', { hasText: name }).filter({ visible: true })

test('Problem: Urteil, Vorfall mit Ursache, Sprung zum Dienst', async ({ page }) => {
  const errors = await open(page, reports.problem)
  await expect(page.getByRole('heading', { name: '1 Vorfall braucht dich' })).toBeVisible()
  await expect(page.getByText('HTTP 503 (erwartet 200-399)')).toBeVisible()
  // the log keeps the past as well: the incident leads, history follows
  await expect(page.getByRole('heading', { name: 'Sieben Tage' })).toBeVisible()
  await expect(page.locator('.lane')).toHaveCount(7)
  expect(await noHorizontalOverflow(page)).toBe(true)
  await page.getByRole('button', { name: 'Zum Dienst' }).click()
  await expect(page.locator('[aria-current="page"]').filter({ visible: true })).toHaveText(/Dienste/)
  expect(errors).toEqual([])
})

test('Ruhig: kein Fehlerzähler in der Navigation, kein Vorfall', async ({ page }) => {
  const errors = await open(page, reports.calm)
  await expect(page.getByRole('heading', { name: 'Ruhige Schicht' })).toBeVisible()
  // the all-clear is said exactly once: a doubled sentence makes the log look generated
  await expect(page.getByText(/Keine Unterbrechung über der Alarmschwelle/)).toHaveCount(1)
  await expect(page.locator('.pip')).toHaveCount(0)
  expect(await noHorizontalOverflow(page)).toBe(true)
  expect(errors).toEqual([])
})

test('Ruhig mit Vorgeschichte: Ausfälle stehen unter ihrem Tag, nichts doppelt', async ({ page }) => {
  const errors = await open(page, { ...reports.calm, recentOutages: reports.problem.recentOutages })
  // a time without its day is unreadable once the window spans several days
  await expect(page.locator('.past time').first()).toHaveText(/^\d{2}\.\d{2}\. \d{2}:\d{2}$/)
  // the outage also stands on its day band
  await expect(page.locator('.lane i')).not.toHaveCount(0)
  await expect(page.getByText(/Keine Unterbrechung über der Alarmschwelle/)).toHaveCount(0)
  await expect(page.getByText('api.example.org', { exact: false })).toHaveCount(1)
  expect(errors).toEqual([])
})

test('Vergangener Ausfall: Ursache auf Klick, mit Deutung und Zeitraum', async ({ page }) => {
  let asked = ''
  await page.route('**/api/checks/7/outage*', (r) => {
    asked = r.request().url()
    return r.fulfill({ json: { checkId: 7, from: '2026-11-27T04:33:54Z', to: '2026-11-27T04:35:55Z', causes: [
      { statusCode: 502, message: 'HTTP 502 (erwartet 200-399)', hint: 'Proxy erreicht den Dienst dahinter nicht', count: 3, first: '2026-11-27T04:33:54Z', last: '2026-11-27T04:34:54Z' },
      { statusCode: null, message: 'Zeitüberschreitung nach 10 s', hint: null, count: 1, first: '2026-11-27T04:35:24Z', last: '2026-11-27T04:35:24Z' },
    ], before: { hourMs: 820, baselineMs: 110, slower: true } } })
  })
  const errors = await open(page, { ...reports.calm, recentOutages: reports.problem.recentOutages })
  const button = page.getByRole('button', { name: 'Ursache' })
  await expect(button).toHaveAttribute('aria-expanded', 'false')
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await button.click()
  const causes = page.locator('.causes li')
  await expect(causes).toHaveCount(2)
  await expect(causes.first()).toContainText('HTTP 502 (erwartet 200-399)')
  await expect(causes.first()).toContainText('Proxy erreicht den Dienst dahinter nicht')
  await expect(causes.first()).toContainText('3×')
  await expect(page.locator('.cause-before')).toHaveText('Schon davor langsamer: 820 ms in der Stunde davor, sonst 110 ms')
  expect(asked).toContain('from=2026-11-27T04%3A33%3A54Z')
  expect(asked).toContain('to=2026-11-27T04%3A35%3A55Z')
  await button.click()
  await expect(causes).toHaveCount(0)
  expect(await noHorizontalOverflow(page)).toBe(true)
  expect(errors).toEqual([])
})

test('Vergangener Ausfall: Ursache nicht abrufbar ist ein Satz, kein leerer Kasten', async ({ page }) => {
  await page.route('**/api/checks/7/outage*', (r) => r.fulfill({ status: 404, json: { detail: 'weg' } }))
  await open(page, { ...reports.calm, recentOutages: reports.problem.recentOutages })
  await page.getByRole('button', { name: 'Ursache' }).click()
  await expect(page.locator('.causes')).toHaveText('Ursache nicht abrufbar')
})

test('Veraltete Erwartung: sichtbar als Hinweis, nicht als Vorfall', async ({ page }) => {
  const errors = await open(page, reports.staleExpectation)
  // The 13-hour critical alert was making the operator look at a container that was decommissioned on purpose.
  await expect(page.getByRole('heading', { name: 'Ruhige Schicht' })).toBeVisible()
  await expect(page.locator('.verdict')).not.toHaveClass(/problem/)
  // still in the log, so the stale rule stays visible
  await expect(page.getByText('Erwartung veraltet').first()).toBeVisible()
  await expect(page.locator('.note')).toContainText('AgentContainerDown')
  // and never among the open incidents
  await expect(page.locator('.inc')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('Quellen stehen einmal auf dem Schirm, nicht doppelt', async ({ page }) => {
  const errors = await open(page, reports.calm)
  // The sidebar footer and the log's own panel listed the same four sources, so a desktop viewport showed
  // all four twice. Exactly one copy may be VISIBLE: the hidden one still sits in the DOM on a phone.
  await expect(page.getByText('Totmann extern').filter({ visible: true })).toHaveCount(1)
  await expect(page.getByText('Dienstprüfung').filter({ visible: true })).toHaveCount(1)
  expect(errors).toEqual([])
})

test('Warnungen sind keine unerreichbaren Quellen; gemischte Ursachen bleiben getrennt', async ({ page }) => {
  const warning = { kind: 'ALERT', severity: 'UNCERTAIN', name: 'DiskPressure', state: 'WARNING', label: 'Warnung', since: checkedAt, detail: 'Speicherplatz knapp', checkId: null }
  await open(page, { ...reports.calm, status: 'UNCERTAIN', counts: { ...reports.calm.counts, uncertain: 3 },
    incidents: [warning, { ...warning, name: 'SwapPressure' }, { ...warning, name: 'CpuPressure' }] })
  await expect(page.getByRole('heading', { name: '3 Warnungen' })).toBeVisible()
  await expect(page.locator('.verdict-sub')).not.toContainText('antwortet nicht')
  await page.route('**/api/overview', (r) => r.fulfill({ json: { ...reports.dockerGone,
    counts: { ...reports.dockerGone.counts, uncertain: 2 }, incidents: [...reports.dockerGone.incidents, warning] } }))
  await page.reload()
  await expect(page.getByRole('heading', { name: '1 Warnung · 1 Quelle unklar' })).toBeVisible()
  await expect(page.locator('.verdict-sub')).toContainText('Nicht alle Zustände sind bestätigt')
})

test('Problem mit Warnung und unbekanntem Zustand erfindet keine Quelle', async ({ page }) => {
  await open(page, { ...reports.problem, counts: { ...reports.problem.counts, uncertain: 2 }, incidents: [
    ...reports.problem.incidents,
    { kind: 'ALERT', severity: 'UNCERTAIN', name: 'SamplePressure', state: 'WARNING', label: 'Warnung', since: checkedAt, detail: 'Speicherplatz knapp', checkId: null },
    { kind: 'CONTAINER', severity: 'UNCERTAIN', name: 'sample-worker-1', state: 'UNKNOWN', label: 'Unbekannt', since: null, detail: 'Zustand unbekannt', checkId: null },
  ] })
  await expect(page.getByRole('heading', { name: '1 Vorfall braucht dich' })).toBeVisible()
  await expect(page.locator('.verdict-sub')).toHaveText('Dazu 1 Warnung · 1 Zustand unklar.')
})

test('Docker weg: unklar statt ruhig', async ({ page }) => {
  const errors = await open(page, reports.dockerGone)
  await expect(page.getByRole('heading', { name: '1 Quelle ist unklar' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ruhige Schicht' })).toHaveCount(0)
  await expect(page.locator('.inc').getByText('Nicht erreichbar')).toBeVisible()
  expect(errors).toEqual([])
})

test('Container-Vorfall verlinkt nach Portainer statt in die App', async ({ page }) => {
  const errors = await open(page, reports.degradedContainer)
  const link = page.getByRole('link', { name: /Logs in Portainer/ })
  await expect(link).toHaveAttribute('href', /portainer\.example\.org/)
  expect(errors).toEqual([])
})

test('Navigation ist per Tastatur bedienbar', async ({ page }) => {
  await open(page, reports.problem)
  // shortcut: focus set directly, because WebKit skips buttons on Tab unless the OS keyboard-navigation setting is on
  await nav(page, 'Dienste').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.page-h h1')).toHaveText('Dienste')
})

test('Volume-Alarm springt zu Laufwerke', async ({ page }) => {
  const disk = { kind: 'ALERT', severity: 'UNCERTAIN', name: 'DiskHigh', state: 'WARNING', label: 'Alarm', since: checkedAt, detail: 'Platte über 85 % belegt.', checkId: null, mountpoint: '/' }
  await page.route('**/api/filesystems', (r) => r.fulfill({ json: { checkedAt, filesystems: [] } }))
  await page.route('**/api/docker-disk', (r) => r.fulfill({ status: 503, json: { detail: 'aus', checkedAt } }))
  await page.route('**/api/directories*', (r) => r.fulfill({ status: 503, json: { detail: 'aus', checkedAt } }))
  await open(page, { ...reports.calm, status: 'UNCERTAIN', counts: { ...reports.calm.counts, uncertain: 1 }, incidents: [disk] })
  await page.getByRole('button', { name: 'Zu Laufwerke' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Laufwerke' })).toBeVisible()
})

test('Übergabe kopieren legt den Vorfall als Text in die Zwischenablage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { (window as unknown as { copied: string }).copied = t } } })
  })
  await open(page, reports.problem)
  const button = page.getByRole('button', { name: 'Übergabe kopieren' })
  await button.click()
  await expect(page.getByRole('button', { name: 'Kopiert' })).toBeVisible()
  const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied)
  expect(copied).toContain('api.example.org: Ausgefallen, offen seit')
  expect(copied).toContain('HTTP 503 (erwartet 200-399)')
  await expect(page.getByRole('button', { name: 'Übergabe kopieren' })).toBeVisible({ timeout: 5000 })
})

test('Gemeinsame Ursache: Namensauflösung auf mehreren Domains ist eine Zeile, die Einzelfälle aufklappbar', async ({ page }) => {
  const o = (id: number, host: string, start: string) => ({ checkId: id, name: host, start, end: '2026-11-27T04:40:00Z', durationSeconds: 300, failures: 3, host, nameResolution: true })
  const members = [o(1, 'shop.example.org', '2026-11-27T04:34:05Z'), o(2, 'api.example.net', '2026-11-27T04:34:10Z'), o(3, 'docs.example.com', '2026-11-27T04:34:50Z')]
  const single = { checkId: 4, name: 'mail.example.org', start: '2026-11-26T09:00:00Z', end: '2026-11-26T09:05:00Z', durationSeconds: 300, failures: 3 }
  const errors = await open(page, { ...reports.calm, recentOutages: [...members, single],
    outageGroups: [{ kind: 'NAME_RESOLUTION', start: '2026-11-27T04:34:05Z', end: '2026-11-27T04:40:00Z', domains: 3, members }] })
  const rows = page.locator('ul.pasts').first().locator(':scope > li')
  await expect(rows).toHaveCount(2)
  const group = rows.first()
  await expect(group).toContainText('3 Dienste auf 3 Domains')
  await expect(group).toContainText('Namensauflösung gescheitert')
  await expect(group.getByText('api.example.net')).toBeHidden()
  expect((await group.locator('summary').boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await group.locator('summary').click()
  await expect(group.getByText('api.example.net')).toBeVisible()
  await expect(rows.last()).toContainText('mail.example.org')
  expect(await noHorizontalOverflow(page)).toBe(true)
  expect(errors).toEqual([])
})

test('Die Lage-Spalte wiederholt keine Vorfälle, die schon im Schichtbuch stehen', async ({ page }) => {
  const errors = await open(page, reports.problem)
  const name = reports.problem.incidents[0].name
  await expect(page.getByText(name, { exact: true }).filter({ visible: true })).toHaveCount(1)
  expect(errors).toEqual([])
})