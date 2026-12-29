// Tries to break the running platform from outside, the way a stranger or a curious user would.
import { execFileSync } from 'node:child_process'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

const as = async (page: Page, who: string) => { await page.context().clearCookies(); await page.goto('/sign-in'); await page.selectOption('select[name=person]', { label: who }); await page.click('text=Open'); await page.waitForURL((u) => u.pathname !== '/sign-in') }
const hour = (back = 0) => new Date(Math.floor(Date.now() / 3.6e6 - back) * 3.6e6).toISOString().slice(0, 13) + ':00Z'
const line = (o: object = {}) => ({ id: crypto.randomUUID(), source: 'camera', hour: hour(), kind: 'paper_mailer', count: 1, confidence: 0.9, size: 'medium', model: 'someone-elses-1', ...o })
const post = (r: APIRequestContext, key: string, data: unknown) => r.post('/api/v1/items', { headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, data: typeof data === 'string' ? Buffer.from(data) : (data as object) })
const NEW = '66'
let key = ''

test.describe.configure({ mode: 'serial' })
test('a device written by someone else works from the published format alone', async ({ page, request }) => {
  await as(page, 'WSTED operator'); await page.goto('/new')
  await page.fill('[name=code]', NEW); await page.fill('[name=area]', '<script>alert(1)</script>'); await page.fill('[name=homes]', '9'); await page.click('text=Add the building'); await page.waitForURL(`**/b/${NEW}/setup`)
  await page.fill('[name=name]', '=HYPERLINK("http://x")<img src=x onerror=alert(1)>'); await page.click('button:has-text("Add device")')
  key = (await page.locator('.secret code').textContent())!
  const schema = await (await request.get('/api/v1/schema')).json(); expect(schema.additionalProperties).toBe(false)
  const r = await post(request, key, { message: 1, items: [line()], health: [{ hour: hour(), view: 'clear' }] })
  expect(r.status()).toBe(200); expect(await r.json()).toEqual({ accepted: 1, repeated: 0, health: 1 })
})

test('broken, oversized and disguised messages are refused, and the server stays up', async ({ request }) => {
  const image = 'data:image/jpeg;base64,/9j/SECRETPICTURE'
  const tries: [string, unknown, number][] = [
    ['not JSON', '{"message":1,', 422], ['empty', '', 422], ['null', 'null', 422], ['a list', '[]', 422], ['deep nesting', '['.repeat(100_000), 422],
    ['version 2', { message: 2 }, 422], ['a picture as a field', { message: 1, items: [line({ image })] }, 422], ['a picture as the model', { message: 1, items: [line({ model: image })] }, 422],
    ['prototype keys', `{"message":1,"__proto__":{"a":1},"items":[]}`, 422], ['a zero byte', { message: 1, items: [line({ id: 'abcdefgh\u0000' })] }, 422],
    ['too many lines', { message: 1, items: Array.from({ length: 501 }, () => line()) }, 422], ['too large', ' '.repeat(300 * 1024), 413],
    ['a huge number', `{"message":1,"items":[],"waiting":1e400}`, 422], ['a constructor kind', { message: 1, items: [line({ kind: 'constructor' })] }, 422],
  ]
  for (const [name, body, want] of tries) { const r = await post(request, key, body); expect(r.status(), name).toBe(want); expect(await r.text(), name).not.toContain('SECRET') }
  for (const bad of ['', 'Bearer', `Basic ${key}`, `Bearer ${key}x`, `Bearer bin_${'A'.repeat(43)}`, `Bearer ' or 1=1 --`]) expect((await request.post('/api/v1/items', { headers: { authorization: bad }, data: { message: 1 } })).status(), bad).toBe(401)
  expect((await request.get('/api/v1/items')).status()).toBe(405)
  expect((await post(request, key, { message: 1 })).status()).toBe(200)
})

test('forty copies of one message at the same moment count once', async ({ page, request }) => {
  const body = { message: 1, items: Array.from({ length: 5 }, () => line({ kind: 'plastic_mailer' })) }
  const all = await Promise.all(Array.from({ length: 40 }, () => post(request, key, body)))
  expect(all.map((r) => r.status()).filter((s) => s !== 200)).toEqual([])
  expect((await Promise.all(all.map((r) => r.json()))).reduce((n, r) => n + r.accepted, 0)).toBe(5)
  await as(page, 'WSTED operator'); await page.goto(`/b/${NEW}?month=${new Date().toISOString().slice(0, 7)}`); await expect(page.locator('tr.lead .num').first()).toHaveText('5')
})

test('names with code in them are shown as text, and odd addresses are a plain “not found”', async ({ page }) => {
  let popped = false; page.on('dialog', (d) => { popped = true; void d.dismiss() })
  await as(page, 'WSTED operator')
  for (const path of [`/b/${NEW}/setup`, `/b/${NEW}/record`, '/devices', '/supply']) { await page.goto(path); await page.waitForLoadState('load') }
  expect(popped).toBe(false)
  for (const path of ['/b/%00', '/b/%E0%A4%A', '/b/..%2f..%2fetc', `/b/${'9'.repeat(5000)}`, `/b/'%20or%201=1--`]) { const r = await page.request.get(path); expect(r.status(), path).toBeGreaterThanOrEqual(400); expect(r.status(), path).toBeLessThan(500) }
  for (const path of ['/api/pulse?code=%00', '/api/files/report?code=%00&month=2026-11']) expect((await page.request.get(path)).status(), path).toBe(404)
  for (const m of ['', '2026-13', '2999-01', '../../x']) expect((await page.request.get(`/api/files/city?month=${m}`)).status(), m).toBe(400)
  expect((await page.goto('/buildings?month=2026-99'))!.status()).toBe(200)
})

test('another website can’t act for someone who is signed in, and the cookie is out of reach of scripts', async ({ page, playwright }) => {
  await as(page, 'WSTED operator')
  const [cookie] = await page.context().cookies(); expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' }); expect(await page.evaluate(() => document.cookie)).toBe('')
  await page.goto('/people')
  let sent: { action: string; body: Buffer; type: string } | undefined
  page.on('request', (r) => { const a = r.headers()['next-action']; if (a && !sent) sent = { action: a, body: r.postDataBuffer()!, type: r.headers()['content-type'] } })
  await page.fill('[name=signIn]', 'csrf-one'); await page.locator('.ticks input').first().check(); await page.click('text=Add and get a link'); await expect(page.locator('.reply .secret')).toBeVisible()
  const forged = Buffer.from(sent!.body.toString('latin1').replace('csrf-one', 'csrf-two'), 'latin1')
  const call = async (headers: Record<string, string>) => { const c = await playwright.request.newContext({ baseURL: 'http://localhost:3100' }); const r = await c.post('/people', { headers: { 'next-action': sent!.action, 'content-type': sent!.type, ...headers }, data: forged, maxRedirects: 0 }); const t = await r.text(); await c.dispose(); return { s: r.status(), t } }
  expect((await call({ cookie: `bin_session=${cookie.value}`, origin: 'https://evil.example' })).s).toBe(500)
  await call({ origin: 'http://localhost:3100' }) // no cookie
  await call({ cookie: 'bin_session=guess', origin: 'http://localhost:3100' })
  await page.reload(); await expect(page.locator('main')).toContainText('csrf-one'); await expect(page.locator('main')).not.toContainText('csrf-two')
  // A staff member replays the operator's own request.
  await as(page, 'Staff, Building 04'); const [staff] = await page.context().cookies()
  const r = await call({ cookie: `bin_session=${staff.value}`, origin: 'http://localhost:3100' }); expect(r.t).toContain('can’t do that')
  // Signing out really ends the session.
  await page.click('text=Sign out'); await page.waitForURL('**/sign-in')
  const old = await playwright.request.newContext({ baseURL: 'http://localhost:3100', extraHTTPHeaders: { cookie: `bin_session=${staff.value}` } }); expect((await old.get('/api/pulse')).status()).toBe(401); await old.dispose()
})

test('nothing on any screen gives the camera’s answer away during a hand count', async ({ page }) => {
  await as(page, 'Staff, Building 02')
  await page.goto('/b/02/count'); await page.fill('[name=guess]', '5'); await page.click('text=Save my guess and start'); await expect(page.locator('main')).toContainText('Count the bag')
  for (const path of ['/buildings', '/b/02', '/b/02/record', '/b/02/count', '/b/02?month=2026-11']) {
    const html = await (await page.request.get(path)).text()
    expect(html, path).not.toMatch(/worth a stop for|\d lb|answer (worth|close|not_yet|unknown)|"(worth|not_yet|close|unknown)"|clear view for/)
  }
  await page.goto('/b/02/count'); await page.click('text=Cancel this hand count'); await expect(page.locator('main')).toContainText('Start with a guess')
})

test('the simulated device runs from the command line, keeps items while offline and stops when its key is replaced', async ({ page }) => {
  const run = (...a: string[]) => { try { return execFileSync('npx', ['tsx', 'device/cli.ts', ...a, '--url', 'http://localhost:3100'], { env: { ...process.env, BIN_KEY: key }, encoding: 'utf8' }) } catch (e) { return `FAILED ${(e as { stdout: string }).stdout}` } }
  expect(run('drop', '10')).toMatch(/sent, 0 waiting/)
  expect(run('drop', '3', '--offline')).toMatch(/waiting for a connection, 4 waiting/)
  expect(run('drop', '1')).toMatch(/sent, 0 waiting/)
  await as(page, 'WSTED operator'); await page.goto(`/b/${NEW}/setup`); page.on('dialog', (d) => d.accept())
  await page.click('text=New key'); await expect(page.locator('.secret').last()).toBeVisible()
  expect(run('drop', '2')).toMatch(/FAILED[\s\S]*refused\. Check the key/)
})
