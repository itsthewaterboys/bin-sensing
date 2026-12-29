import AxeBuilder from '@axe-core/playwright'
import { devices, expect, test, type Page } from '@playwright/test'
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'

// The one-page version, on a phone-sized screen, served as plain files with nothing behind it.
const { defaultBrowserType: _, ...phone } = devices['iPhone 14']
test.use({ ...phone })
let server: Server
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', json: 'application/json' }
test.beforeAll(async () => {
  test.setTimeout(180_000)
  execSync('npm run -s preview')
  server = createServer((q, r) => { const f = `preview/out${q.url === '/' ? '/index.html' : q.url!.split('?')[0]}`; if (!existsSync(f)) { r.statusCode = 404; return r.end() } r.setHeader('content-type', TYPES[f.split('.').pop()!] ?? 'application/octet-stream'); r.end(readFileSync(f)) }).listen(3101)
})
test.afterAll(() => { server.close() })
const open = async (page: Page, at = '') => { const wrong: string[] = []; page.on('pageerror', (e) => wrong.push(e.message)); await page.goto(`http://localhost:3101/${at}`); await expect(page.locator('#see-as')).toBeVisible({ timeout: 45_000 }); await expect(page.locator('h1')).not.toHaveText('Bin sensing'); return wrong }
const see = async (page: Page, label: string) => { await page.selectOption('#see-as', { label }); await page.waitForTimeout(300); await expect(page.locator('h1')).toBeVisible() }

test('every person can open every page they are offered, and it all fits a phone', async ({ page }) => {
  test.setTimeout(150_000)
  const wrong = await open(page)
  for (const who of await page.locator('#see-as option').allTextContents()) {
    await see(page, who)
    const links = [...new Set(await page.locator('nav a, main a').evaluateAll((all) => all.map((a) => a.getAttribute('href')!)))].filter((h) => h.startsWith('/') && !h.startsWith('/api/')).slice(0, 12)
    for (const to of links) {
      const a = page.locator(`a[href="${to}"]`).first()
      if (!(await a.isVisible())) continue
      await a.click(); await page.waitForTimeout(350)
      await expect(page.locator('h1').first(), to).not.toHaveText(/find that|went wrong/i)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${who} ${to}`).toBeLessThanOrEqual(0)
    }
    expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id), who).toEqual([])
  }
  expect(wrong).toEqual([])
})

test('items, the full button, a pickup, a hand count and a file all work inside the page', async ({ page }) => {
  test.setTimeout(120_000)
  const wrong = await open(page)
  await page.click('a[href="/devices"]'); await page.locator('a[href="/device"]').first().click()
  await page.locator('main select').selectOption({ label: await page.locator('main select option', { hasText: 'Building 04' }).first().textContent() as string })
  await page.click('button:text-is("Start")'); await page.click('text=Cut the connection'); await page.click('button:text-is("Paper mailer")'); await expect(page.getByTestId('waiting')).toHaveText('1')
  await page.click('text=Bring the connection back'); await expect(page.getByTestId('waiting')).toHaveText('0')
  await page.click('text=Open the record'); await expect(page.locator('h1')).toHaveText('Record')

  await see(page, 'Porter, Building 04'); await page.click('text=The bin is full'); await expect(page.locator('.fullbox')).toContainText('Marked full')
  await page.click('a[href="/b/04/count"]'); await page.fill('[name=guess]', '9'); await page.click('text=Save my guess and start')
  for (const who of ['Porter, Building 04', 'Staff, Building 04']) {
    await see(page, who); await page.click('a[href="/b/04/count"]')
    for (const box of await page.locator('input[name^="n:"]').all()) await box.fill('5')
    await page.click('text=Save my count')
  }
  await expect(page.locator('.check').first()).toContainText('The camera counted')

  await see(page, 'Hauler, Atlanta'); await page.locator('.route a').nth(2).scrollIntoViewIfNeeded(); await page.locator('.route a').nth(2).click()
  await expect(page.locator('.panel h2')).toContainText('Building 23'); expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0)
  await see(page, 'WSTED operator'); await page.click('a[href="/supply"]')
  await page.locator('a[href^="/api/files/"]').first().click()
  await expect(page.getByRole('dialog').locator('pre')).toContainText(',')
  await page.getByRole('button', { name: 'Close' }).click(); await page.goBack(); await expect(page.locator('h1')).toHaveText('Buildings')
  expect(wrong).toEqual([])
})

test('an address opens its own page, and a reload starts the sample over', async ({ page }) => {
  await open(page, '#b-04-record'); await expect(page.locator('h1')).toHaveText('Record')
  await page.reload(); await expect(page.locator('#see-as')).toBeVisible({ timeout: 45_000 }); await expect(page.locator('h1')).toHaveText('Record')
  await page.evaluate(() => { location.hash = 'nowhere' }); await expect(page.locator('h1')).toHaveText(/find that/)
})
