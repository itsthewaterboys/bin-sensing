import { expect, test } from '@playwright/test'
// Plays a film into the browser's camera: FAKE_VIDEO=/path/to/clip.y4m, and SHOWS=mailer if it isn't a plastic bag.
test.skip(!process.env.FAKE_VIDEO, 'needs a film to play into the camera')
const [name, key] = process.env.SHOWS === 'mailer' ? ['Mailer, paper or plastic', 'mailer'] : ['Plastic bag', 'plastic_bag']
test('the browser camera spots an item and sends one line of text, and nothing else', async ({ page }) => {
  await page.goto('/sign-in'); await page.selectOption('select[name=person]', { label: 'WSTED operator' }); await page.click('text=Open'); await page.waitForURL('**/buildings')
  await page.goto('/b/04/setup'); await page.fill('[name=name]', 'Phone on the bin'); await page.selectOption('[name=simulated]', 'no'); await page.click('button:has-text("Add device")'); await expect(page.locator('.secret')).toBeVisible()
  page.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 600)) })
  const sent: string[] = []; page.on('request', (r) => { if (r.method() !== 'GET' && !r.headers()['next-action']) sent.push(`${r.url()} ${r.postData()}`) })
  await page.goto('/device'); await page.locator('select').selectOption({ label: 'Building 04, Phone on the bin, real' }); await page.click('button:text-is("Start")'); await page.click('text=Start the camera')
  await expect(page.getByText(`Last item: ${name}`)).toBeVisible({ timeout: 60_000 })
  await page.screenshot({ path: 'test-results/camera.png' })
  await expect(page.getByTestId('waiting')).toHaveText('0')
  await page.click('text=Stop the camera')
  const items = sent.flatMap((s) => { expect(s).toMatch(/^http:\/\/localhost:3100\/api\/v1\/items \{/); return JSON.parse(s.slice(s.indexOf('{'))).items })
  expect(items.length).toBeGreaterThan(0); for (const i of items) expect(Object.keys(i).sort()).toEqual(['confidence', 'count', 'hour', 'id', 'kind', 'model', 'size', 'source'])
  expect(items[0]).toMatchObject({ kind: key, model: 'mailer-spotter-2b' })
  expect(Math.max(...sent.map((s) => s.length))).toBeLessThan(2000)
  await page.goto('/b/04/record'); await expect(page.locator('tr.real')).toHaveCount(new Set(items.map((i) => i.id)).size); await expect(page.locator('tr.real').first()).toContainText(name)
  await page.goto('/b/04'); await expect(page.locator('main')).toContainText('A simulated camera is also running here')
  await page.screenshot({ path: 'test-results/camera-report.png', fullPage: true })
})
