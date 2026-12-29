import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const as = async (page: Page, who: string) => { await page.context().clearCookies(); await page.goto('/sign-in'); await page.selectOption('select[name=person]', { label: who }); await page.click('text=Open'); await page.waitForURL((u) => u.pathname !== '/sign-in') }
const lead = async (page: Page) => Number((await page.locator('tr.lead .num').first().textContent())!.replace(',', ''))
const fresh = { code: '99' }

test('an operator sets up a building, a simulated camera and two people, without a developer', async ({ page, browser }) => {
  await as(page, 'WSTED operator')
  await page.goto('/new')
  await page.fill('[name=code]', fresh.code); await page.fill('[name=area]', 'Studio'); await page.fill('[name=homes]', '1')
  await page.selectOption('[name=hauler]', { label: 'Sample Hauler NYC' }); await page.click('text=Add the building')
  await expect(page).toHaveURL(/b\/99\/setup/)
  await page.fill('[name=name]', 'Studio bin'); await page.click('button:has-text("Add device")')
  await expect(page.locator('.secret code')).toContainText(/^bin_/)
  await page.goto('/people')
  for (const name of ['one', 'two']) {
    await page.fill('[name=signIn]', `count-${name}`); await page.fill('[name=label]', `Counter ${name}`)
    await page.locator('.ticks label', { hasText: /^99$/ }).locator('input').check()
    await page.click('text=Add and get a link')
    await expect(page.locator('.reply .secret')).toBeVisible()
    const link = (await page.locator('.reply .secret code').textContent())!
    const own = await browser.newPage(); await own.goto(link); await own.fill('[name=password]', `a long password ${name}`); await own.click('text=Save and sign in')
    await expect(own.locator('.eyebrow')).toContainText('Building 99'); await own.context().close()
    await page.reload()
  }
})

test('the five-minute demonstration, three times in a row', async ({ browser }) => {
  test.setTimeout(150_000)
  const sign = async (who: string, password: string) => { const p = await (await browser.newContext()).newPage(); await p.goto('/sign-in'); await p.fill('[name=name]', who); await p.fill('[name=password]', password); await p.click('button:text-is("Sign in")'); await expect(p.locator('.eyebrow')).toContainText('Building 99'); return p }
  const op = await (await browser.newContext()).newPage(); await as(op, 'WSTED operator')
  const device = await op.context().newPage(); await device.goto('/device')
  await device.locator('select').selectOption({ label: 'Building 99, Studio bin, simulated' }); await device.click('button:text-is("Start")')
  const one = await sign('count-one', 'a long password one'), two = await sign('count-two', 'a long password two')
  await op.goto('/b/99')
  for (let round = 1; round <= 3; round++) {
    const before = await lead(op)
    // 1 and 2: ten items go in, and the record updates by itself on another screen.
    for (let i = 0; i < 4; i++) await device.click('button:text-is("Paper mailer")')
    for (let i = 0; i < 4; i++) await device.click('button:text-is("Plastic mailer")')
    await device.click('button:text-is("Plastic bag")'); await device.click('button:text-is("Other")')
    await expect.poll(() => lead(op), { timeout: 12_000 }).toBe(before + 4)
    // 3: the connection drops, two more go in, and both arrive once it is back.
    await device.click('text=Cut the connection'); await device.click('button:text-is("Plastic mailer")'); await device.click('button:text-is("Plastic mailer")')
    await expect(device.getByTestId('waiting')).toHaveText('2'); await op.waitForTimeout(3500); expect(await lead(op)).toBe(before + 4)
    await device.click('text=Bring the connection back'); await expect(device.getByTestId('waiting')).toHaveText('0')
    await expect.poll(() => lead(op), { timeout: 12_000 }).toBe(before + 6)
    // 4: full, a weighed pickup, and the report shows both.
    await one.goto('/b/99'); await one.click('text=The bin is full'); await expect(one.locator('.fullbox')).toContainText('Marked full')
    const pick = await op.context().newPage(); await pick.goto('/b/99/pickups'); await pick.fill('[name=weight]', `${round}.5`); await pick.click('text=Save the pickup'); await expect(pick.locator('.narrow')).toContainText('Pickup saved'); await pick.close()
    await expect(op.locator('main')).toContainText(`${round}.5 lb`, { timeout: 12_000 })
    // 5: a guess, two blind counts, and how far off the camera was.
    await one.goto('/b/99/count'); await one.fill('[name=guess]', '7'); await one.click('text=Save my guess and start')
    await two.goto('/b/99'); await expect(two.locator('main')).toContainText('hand count is under way'); await expect(two.locator('table')).toHaveCount(0)
    expect((await two.request.get(`/api/files/report?code=99&month=${new Date().toISOString().slice(0, 7)}`)).status()).toBe(409)
    for (const p of [one, two]) { await p.goto('/b/99/count'); for (const [k, n] of [['plastic_mailer', 8], ['paper_mailer', 4], ['plastic_bag', 1]]) await p.fill(`[name="n:${k}"]`, String(n)); await p.click('text=Save my count'); if (p === one) await expect(p.locator('main')).toContainText('Your count is in') }
    await expect(two.locator('.check').first()).toContainText(/The camera counted 17% under/)
  }
  await op.goto('/b/99'); await expect(op.locator('.check')).toHaveCount(3)
})

test('staff cannot reach another building by its address', async ({ page }) => {
  await as(page, 'Staff, Building 04')
  for (const path of ['/b/01', '/b/01/record', '/b/01/count', '/b/01/pickups', '/b/01/setup', '/b/04/setup', '/devices', '/people', '/materials', '/supply', '/stops', '/new', '/device', '/haulers']) {
    const r = await page.goto(path); expect(r!.status(), path).toBe(404); expect(await page.content(), path).not.toContain('Mailroom bin')
  }
  for (const [path, want] of [['/api/files/report?code=01&month=2026-11', 404], ['/api/files/city?month=2026-11', 403], ['/api/files/nano?month=2026-11', 403], ['/api/pulse?code=01', 404]] as const) expect((await page.request.get(path)).status(), path).toBe(want)
  await as(page, 'Hauler, Atlanta')
  for (const path of ['/b/04', '/b/22/record', '/b/22/count', '/b/22/setup']) expect((await page.goto(path))!.status(), path).toBe(404)
  await page.context().clearCookies(); await page.goto('/b/04'); await expect(page).toHaveURL(/sign-in/)
})

test('every screen fits a phone and a laptop, and passes the accessibility checks in light and dark', async ({ page }) => {
  test.setTimeout(240_000)
  const screens: [string, string[]][] = [['WSTED operator', ['/buildings', '/buildings?place=chute', '/b/04', '/b/04?place=chute', '/b/06', '/b/03', '/b/04/record', '/b/04/record?show=unsure', '/b/04/count', '/b/04/pickups', '/b/04/setup', '/new', '/devices', '/people', '/materials', '/supply', '/stops', '/haulers', '/device', '/path', '/whats-new']], ['Staff, Building 04', ['/b/04', '/b/04/pickups', '/b/04/count']], ['Hauler, New York', ['/stops', '/buildings', '/b/02', '/b/02/pickups', '/haulers']]]
  const errors: string[] = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(`${page.url()} ${m.text()}`) }); page.on('pageerror', (e) => errors.push(`${page.url()} ${e.message}`))
  for (const [who, paths] of screens) {
    await as(page, who)
    for (const path of paths) for (const [width, colorScheme] of [[360, 'light'], [1280, 'dark']] as const) {
      await page.setViewportSize({ width, height: 800 }); await page.emulateMedia({ colorScheme }); await page.goto(path)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} at ${width}`).toBeLessThanOrEqual(0)
      const found = (await new AxeBuilder({ page }).analyze()).violations
      expect(found.map((v) => `${v.id}: ${v.nodes[0].target} ${v.nodes[0].failureSummary}`), `${path} at ${width}`).toEqual([])
    }
  }
  expect(errors).toEqual([])
})

test('a hauler picks a stop, logs the pickup, and the stop empties', async ({ page }) => {
  await as(page, 'Hauler, Atlanta'); await expect(page).toHaveURL(/\/stops$/); await expect(page.locator('h1')).toContainText('4 stops')
  await page.click('.route a[href*="at=22"]'); await expect(page.locator('.panel h2')).toContainText('Building 22'); await expect(page).toHaveURL(/at=22/)
  await page.click('text=Most first'); await expect(page.locator('.route strong').first()).toHaveText('Building 21'); await expect(page.locator('.panel h2')).toContainText('Building 22')
  await page.goto('/b/21/pickups'); await page.fill('[name=weight]', '31.5'); await page.click('text=Save the pickup'); await expect(page.locator('.narrow')).toContainText('Pickup saved')
  await page.goto('/stops?at=21'); await expect(page.locator('.panel .figure')).toHaveText(/^0.lb$/)
  expect((await page.goto('/supply'))!.status()).toBe(404)
  const file = await (await page.request.get(`/api/files/stops?month=${new Date().toISOString().slice(0, 7)}`)).text(); expect(file).toContain('\n21,'); expect(file).not.toContain('\n04,')
})

test('the receipt can be passed on, and the record can be narrowed down', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { (window as any).copied = t } } }) })
  await as(page, 'WSTED operator'); await page.goto('/b/02'); await page.click('text=Share this receipt'); await expect(page.locator('.share')).toContainText('Copied')
  const text = await page.evaluate(() => (window as any).copied); expect(text).toMatch(/^Building 02, .*\(simulated\)/); expect(text).toMatch(/Next: /)
  await page.goto('/b/04/record'); await page.click('.switch >> text=Trash chute'); await expect(page.locator('.lines tbody tr').first()).toContainText('Chute'); await expect(page.locator('.lines tbody tr', { hasText: 'Bin' })).toHaveCount(0)
  await page.click('.switch >> text=Unsure'); await expect(page.locator('.lines tbody tr td:first-child', { hasNotText: 'Unsure' })).toHaveCount(0); expect(await page.locator('.lines tbody tr').count()).toBeGreaterThan(0)
})

test('the supply sliders change the estimate', async ({ page }) => {
  await as(page, 'WSTED operator'); await page.goto('/supply'); const pounds = page.locator('.weights strong').first(), before = await pounds.textContent()
  await page.locator('#buildings').fill('80'); await expect(pounds).not.toHaveText(before!); await expect(page.locator('.result .figure')).toContainText('$')
  await page.click('.panel >> text=City'); await expect(page.locator('.sheet')).toContainText('held back'); expect(await page.locator('#buildings').inputValue()).toBe('80')
})

test('the report prints on one page', async ({ page }) => {
  await as(page, 'WSTED operator'); await page.goto('/b/04')
  const pdf = (await page.pdf({ preferCSSPageSize: true, path: 'test-results/report.pdf' })).toString('latin1')
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1)
})

test('works with the keyboard alone', async ({ page }) => {
  await as(page, 'Staff, Building 05'); await page.goto('/b/05')
  await page.keyboard.press('Tab'); await expect(page.locator('.skip')).toBeFocused()
  for (let i = 0; i < 30 && !(await page.evaluate(() => document.activeElement?.textContent === 'The bin is full')); i++) await page.keyboard.press('Tab')
  await page.keyboard.press('Enter'); await expect(page.locator('.fullbox')).toContainText('Marked full')
})

test('a simulated batch goes the whole way, from the bin and from the chute', async ({ page }) => {
  await as(page, 'WSTED operator')
  const step = async (name: string) => Number(await page.locator('.path li', { has: page.getByRole('heading', { name, exact: true }) }).locator('.figure').textContent())
  for (const [which, says] of [['mailroom bin', 'One line for this building'], ['trash chute', 'never counts toward a stop']]) {
    await page.goto('/path'); await page.locator('main select').selectOption({ label: `Building 04, ${which}` }); await page.click('text=Drop 20 items')
    await expect(page.locator('.path li')).toHaveCount(6)
    const logged = await step('Logged on the device')
    expect(await step('Dropped')).toBe(20); expect(logged).toBeGreaterThan(0); expect(logged).toBeLessThanOrEqual(20)
    for (const s of ['Sent', 'Stored by the platform', 'Added to the report']) expect(await step(s), s).toBe(logged)
    await expect(page.locator('main')).toContainText(`${logged} waited on the device`); await expect(page.locator('main')).toContainText(says)
    expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([])
  }
})
