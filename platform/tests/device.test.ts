import { readFileSync } from 'node:fs'
import { message } from '../server/message'
import { expect, it } from 'vitest'
import { Outbox, type ItemLine, type Sender } from '../device/outbox'
import { item, random } from '../device/simulated'
import { ingest } from '../server/ingest'
import { getReport } from '../server/report'
import { apart, answer } from '../server/estimate'
import { fromLocal, monthRange } from '../server/time'
import { settings } from '../settings'
import { building, camera, freshDb, iso } from './helpers'

const NOW = new Date('2027-01-15T17:00:00Z')
const drop = (kind = 'paper_mailer', o: Partial<ItemLine> = {}) => ({ ...item(kind, random(1), iso(NOW)), ...o })

it('a day offline loses nothing and counts nothing twice', async () => {
  const db = await freshDb(), b = await building(db, 'D1'), { key } = await camera(db, b, new Date('2027-01-01T05:00:00Z'))
  let wifi = false, loseReply = 0, saved = ''
  const send: Sender = async (body) => {
    if (!wifi) throw new Error('offline')
    const out = await ingest(db, key, JSON.parse(JSON.stringify(body)), NOW)
    if (loseReply-- > 0) throw new Error('the answer got lost') // saved by the platform, unknown to the device
    return out
  }
  const box = new Outbox(Outbox.empty(), (s) => { saved = JSON.stringify(s) }, send)
  for (let i = 0; i < 250; i++) box.add(drop())
  for (let h = 0; h < 24; h++) box.on('clear', iso(+NOW - h * 3600e3))
  expect(await box.flush()).toBe('offline')
  const again = new Outbox(JSON.parse(saved), () => {}, send) // the power went too
  wifi = true; loseReply = 2
  expect(await again.flush()).toBe('offline'); expect(await again.flush()).toBe('offline'); expect(await again.flush()).toBe('sent')
  expect(again.waiting).toBe(0)
  expect((await getReport(db, b, '2027-01', NOW)).report.bin.real!.lead).toBe(250)
  await db.close()
})
it('one bad line is set aside and the rest get through', async () => {
  const db = await freshDb(), b = await building(db, 'D2'), { key } = await camera(db, b, new Date('2027-01-01T05:00:00Z'))
  const box = new Outbox(Outbox.empty(), () => {}, (body) => ingest(db, key, JSON.parse(JSON.stringify(body)), NOW))
  for (let i = 0; i < 30; i++) box.add(drop(i === 17 ? 'nonsense' : 'paper_mailer'))
  box.on('clear', iso(NOW))
  expect(await box.flush()).toBe('sent'); expect(box.state.refused).toBe(1)
  expect((await getReport(db, b, '2027-01', NOW)).report.bin.real!.lead).toBe(29)
  await db.close()
})
it('a refused key keeps the lines, and an item dropped while sending is kept', async () => {
  const box = new Outbox(Outbox.empty(), () => {}, async () => ({ status: 403 })); box.add(drop())
  expect(await box.flush()).toBe('stopped'); expect(box.waiting).toBe(1)
  let first = true
  const busy = new Outbox(Outbox.empty(), () => {}, async () => { if (first) { first = false; busy.add(drop()) } return { status: 200 } })
  busy.add(drop()); await busy.flush(); expect(busy.waiting).toBe(0)
})
it('works out the edges by hand', () => {
  expect(answer([20, 40], 20, 0, 0.1)).toBe('close'); expect(answer([20.1, 40], 20, 1, 0.1)).toBe('worth'); expect(answer([5, 20], 20, 0, 0.1)).toBe('close'); expect(answer([5, 19], 20, 0.1, 0.1)).toBe('not_yet'); expect(answer(null, 20, 0, 0.1)).toBe('none')
  expect(apart({ a: 10, b: 0 }, { a: 0, b: 10 }, ['a', 'b'])).toBe(2); expect(apart({ a: 0 }, { a: 0 }, ['a'])).toBe(0); expect(apart({ a: 10 }, { a: 9 }, ['a'])).toBeCloseTo(0.1)
  expect(fromLocal('2027-07-04T12:00', 'America/New_York')!.toISOString()).toBe('2027-07-04T16:00:00.000Z'); expect(fromLocal('2027-02-30T12:00', 'America/New_York')).toBeNull()
  expect(monthRange('2027-12', 'America/New_York')[1].toISOString()).toBe('2028-01-01T05:00:00.000Z')
  expect(settings.rules.keepLinesDays).toBeGreaterThanOrEqual(settings.rules.lateDays + 31)
})

it('the release notes start with this version, and the guide’s example is accepted as written', () => {
  const at = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8')
  const [, major, minor, patch] = /^## (\d+)\.(\d+)(?:\.(\d+))?/m.exec(at('../../CHANGELOG.md'))!
  expect(`${major}.${minor}.${patch ?? 0}`).toBe(JSON.parse(at('../package.json')).version)
  const example = /-d '(\{[\s\S]+?\})'\n/.exec(at('../../docs/message.md'))![1].replaceAll(/'"\$\(date[^)]+\)"'/g, '2027-01-15T17:00:00Z')
  expect(message.safeParse(JSON.parse(example)).success).toBe(true)
})
