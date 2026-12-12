import { expect, test, type Page } from '@playwright/test'

const checkedAt = '2026-11-28T07:12:04Z'
const checks = [
  { id: 1, name: 'Zeta API', url: 'https://api.example.org', state: 'DOWN', label: 'Ausgefallen', lastError: 'HTTP 503 – Dienst vorübergehend nicht verfügbar', lastLatencyMs: null },
  { id: 2, name: 'Alpha Web', url: 'https://web.example.org', state: 'UP', label: 'Erreichbar', lastError: null, lastLatencyMs: 42 },
  { id: 3, name: 'Beta Probe', url: 'https://probe.example.org', state: 'PENDING', label: 'Unklar', lastError: null, lastLatencyMs: null },
].map((c) => ({ ...c, since: checkedAt, lastCheckedAt: checkedAt, lastStatusCode: null, uptime24h: null, uptime30d: null }))
const containers = [
  { name: 'sample-api-1', stack: 'sample', image: 'example/api:1', state: 'DEGRADED', label: 'Gestört', detail: 'Hart beendet per SIGKILL (Exit 137): OOM oder Stop-Timeout' },
  { name: 'sample-web-1', stack: 'sample', image: 'example/web:1', state: 'RUNNING', label: 'Läuft', detail: 'Up 2 hours' },
  { name: 'archive-job-1', stack: 'archive', image: 'example/job:1', state: 'STOPPED', label: 'Gestoppt', detail: 'Exited (0)' },
]
// Synthetic: one enabled agent down, one retired container still in the alert rule, one in agreement.
const drift = { checkedAt, inventoryGeneratedAt: '2026-11-28T06:00:00Z', ruleSource: 'OK', items: [
  { container: 'agent-billing', agent: 'billing', agentName: 'Billing Bot', inventory: 'ACTIVE', rule: 'ACTIVE', state: 'STOPPED', stateLabel: 'Gestoppt', verdict: 'MISSING', label: 'Soll laufen, läuft nicht' },
  { container: 'agent-retired', agent: null, agentName: null, inventory: 'NONE', rule: 'ACTIVE', state: null, stateLabel: 'Nicht vorhanden', verdict: 'STALE_RULE', label: 'Alarmregel veraltet' },
  { container: 'agent-web', agent: 'web', agentName: 'Web Bot', inventory: 'ACTIVE', rule: 'ACTIVE', state: 'RUNNING', stateLabel: 'Läuft', verdict: 'OK', label: 'Stimmt' },
] }
const nav = (page: Page, name: string) => page.locator('.nav button, .tabbar button', { hasText: name }).filter({ visible: true })

async function open(page: Page, view: string) {
  await page.route('**/api/overview', (r) => r.fulfill({ json: { checkedAt, status: 'CALM', counts: { problem: 0, uncertain: 0, ok: 1, stopped: 0, paused: 0 }, sources: [], incidents: [], recentOutages: [] } }))
  await page.route('**/api/checks', (r) => r.fulfill({ json: { checkedAt, checks } }))
  await page.route('**/api/checks/*/history*', (r) => r.fulfill({ json: { checkId: 0, from: checkedAt, to: checkedAt, buckets: [] } }))
  await page.route('**/api/containers', (r) => r.fulfill({ json: { checkedAt, containers } }))
  await page.route('**/api/drift', (r) => r.fulfill({ json: drift }))
  await page.goto('/')
  await nav(page, view).click()
}

test('Dienste: lokale Suche, Zustand, Sortierung und Zurücksetzen', async ({ page }) => {
  await open(page, 'Dienste')
  const rows = page.locator('.checks-table tbody tr')
  await expect(rows).toHaveCount(3)
  await page.getByLabel('Dienste suchen').fill(' API ')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('Zeta API')
  await page.getByLabel('Zustand filtern').selectOption('UP')
  await expect(page.getByRole('status', { name: 'Suchergebnis' })).toContainText('Keine Dienste gefunden')
  await page.getByRole('button', { name: 'Filter zurücksetzen' }).click()
  await expect(rows).toHaveCount(3)
  await page.getByLabel('Sortieren nach').selectOption('name')
  await expect(rows.first()).toContainText('Alpha Web')
  await page.getByLabel('Sortieren nach').selectOption('latency')
  await expect(rows.first()).toContainText('Alpha Web')
  await expect(rows.last()).toContainText('Beta Probe')
  await expect(page.getByText('HTTP 503 – Dienst vorübergehend nicht verfügbar')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('Stacks: Suche über Stack und Container, Zustand, kein Treffer und Reset', async ({ page }) => {
  await open(page, 'Stacks')
  await expect(page.locator('.stack')).toHaveCount(2)
  await page.getByLabel('Stacks suchen').fill('sample-web')
  await expect(page.locator('.stack')).toHaveCount(1)
  // Search must not make a broken stack look healthy by dropping its other members.
  await expect(page.locator('.stack summary')).toContainText('1 gestört')
  await page.getByLabel('Stacks suchen').fill('archive')
  await expect(page.locator('.stack summary')).toContainText('archive')
  await page.getByRole('button', { name: 'Gestört oder unklar' }).click()
  await expect(page.getByRole('status', { name: 'Suchergebnis' })).toContainText('Keine Stacks gefunden')
  await page.getByRole('button', { name: 'Filter zurücksetzen' }).click()
  await expect(page.locator('.stack')).toHaveCount(2)
  await expect(page.getByText('Hart beendet per SIGKILL (Exit 137): OOM oder Stop-Timeout')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

for (const scheme of ['light', 'dark'] as const) {
  test(`Sharp Instrument: ${scheme}, Petrol-Auswahl und 44-px-Bedienung`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await open(page, 'Dienste')
    const tokens = await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement)
      return { accent: s.getPropertyValue('--accent').trim(), healthy: s.getPropertyValue('--ok-text').trim(), radius: s.getPropertyValue('--r-card').trim() }
    })
    expect(tokens.accent).toBe(scheme === 'dark' ? '#4fdbc8' : '#006b5f')
    expect(tokens.accent).not.toBe(tokens.healthy)
    expect(tokens.radius).toBe('6px')
    const small = await page.locator('button, input, select, summary, a.btn').evaluateAll((nodes) => nodes.filter((n) => {
      const r = n.getBoundingClientRect()
      return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44)
    }).map((n) => n.outerHTML))
    expect(small).toEqual([])
  })
}
test('Stacks: Soll gegen Ist zeigt Befunde offen, Übereinstimmung auf Klick', async ({ page }) => {
  await open(page, 'Stacks')
  const drift = page.locator('section.drift')
  await expect(drift.getByRole('heading', { name: 'Soll gegen Ist' })).toBeVisible()
  await expect(drift).toContainText('2 Befunde · 1 stimmen')
  const open1 = drift.locator('.drift-table').first()
  await expect(open1.locator('tbody tr')).toHaveCount(2)
  await expect(open1.locator('tbody tr').first()).toContainText('Soll laufen, läuft nicht')
  await expect(open1.locator('tbody tr').first()).toContainText('Billing Bot')
  await expect(open1).toContainText('Alarmregel veraltet')
  await expect(drift.getByText('Web Bot')).toBeHidden()
  await drift.getByText('Alle 3 anzeigen').click()
  await expect(drift.getByText('Web Bot')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('Stacks: ohne Inventar steht ein Hinweis, die Containerliste bleibt', async ({ page }) => {
  await open(page, 'Stacks')
  // registered later, so it wins over the healthy mock from open()
  await page.route('**/api/drift', (r) => r.fulfill({ status: 503, json: { detail: 'Kein Inventar eingerichtet.', checkedAt } }))
  await page.locator('button.btn[aria-busy]').click()
  await expect(page.locator('section.drift [role=alert]')).toContainText('Kein Inventar eingerichtet.')
  await expect(page.locator('.stack').first()).toBeVisible()
})