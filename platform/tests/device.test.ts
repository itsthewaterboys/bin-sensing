import { readFileSync } from 'node:fs'
import { message } from '../server/message'
import { expect, it } from 'vitest'
import { decode, Tracker } from '../device/detector'
import { Outbox, type ItemLine, type Sender } from '../device/outbox'
import { item, random } from '../device/simulated'
import { drop as fall, watch } from '../device/scene'
import { totals } from '../server/path'
import { ingest } from '../server/ingest'
import { getReport } from '../server/report'
import { apart, answer } from '../server/estimate'
import { fromLocal, monthRange } from '../server/time'
import { settings } from '../settings'
import { boss, building, camera, freshDb, hauler, iso } from './helpers'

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

it('the camera logs an item once, as the kind the model said most often', () => {
  const t = new Tracker(), see = (kind: string, at: number, box = [10, 10, 60, 60], score = 0.7) => t.see([{ cls: 0, kind, score, box }], at)
  expect([see('plastic_bag', 0), see('mailer', 100), see('mailer', 200, [12, 10, 62, 60], 0.9)].map((x) => x.length)).toEqual([0, 0, 1])
  expect([see('mailer', 300), see('plastic_bag', 400), see('plastic_bag', 500)].flat()).toEqual([])
  expect(see('mailer', 600, [200, 200, 260, 260])).toEqual([]) // something else, seen once
  expect([see('mailer', 5000), see('mailer', 5100), see('mailer', 5200, undefined, 0.8)].flat()).toMatchObject([{ kind: 'mailer', score: 0.8 }]) // the next one
})
it('a different item on the same spot is new, and one hidden for a moment is not', () => {
  const t = new Tracker(), looks = [0, 1, 2, 3, 4].map((n) => { const r = random(n + 1); return Array.from({ length: 108 }, () => r() * 200 - 100) })
  let at = 0
  const show = (n: number, times = 3) => Array.from({ length: times }, () => t.see([{ cls: 0, kind: 'mailer', score: 0.8, box: [10, 10, 60, 60], look: looks[n].map((v) => v + (at % 300) / 50) }], (at += 100))).flat().length
  expect([0, 1, 2, 3, 4].map((n) => show(n))).toEqual([1, 1, 1, 1, 1])
  at += 4000; expect(show(4, 10)).toBe(0)
  at += 12_000; expect(show(4)).toBe(1)
})
it('a mark needs its own kind’s score, and sits where the model put it', () => {
  const grids = [52, 26, 13, 7].map((n) => new Float32Array(n * n * 36)), at = (3 * 26 + 5) * 36 // third grid row down, on the 16-pixel grid
  grids[1][at] = 0.55
  for (const side of [0, 1, 2, 3]) grids[1][at + 4 + side * 8 + 2] = 50 // two steps out on every side
  expect(decode(416, grids, [0.6, 0.6, 0.4, 0.4])).toEqual([])
  const [f] = decode(416, grids, [0.5, 0.6, 0.4, 0.4])
  expect(f.cls).toBe(0); f.box.forEach((v, i) => expect(v).toBeCloseTo([48, 16, 112, 80][i], 3))
})
it('everything the camera can log is on the material list, and the model file knows the same things', () => {
  const model = JSON.parse(readFileSync(new URL('../public/model/model.json', import.meta.url), 'utf8'))
  expect(Object.keys(settings.camera.logs)).toEqual(model.names); expect(model.thresholds).toHaveLength(model.names.length)
  for (const kind of Object.values(settings.camera.logs)) if (kind) expect(settings.materials.map((m) => m.key)).toContain(kind)
})

it('the simulated scene goes from camera to files, and the chute never reaches the hauler', async () => {
  const db = await freshDb(), b = await building(db, 'E1', { haulerId: await hauler(db, 'H E1') }), at = new Date('2027-01-01T05:00:00Z')
  const bin = await camera(db, b, at, { simulated: true }), chute = await camera(db, b, at, { simulated: true, place: 'chute' })
  const ids = Object.fromEntries((await db.q<{ id: string; place: string }>('select id, place from devices')).map((d) => [d.place, d.id]))
  const run = async (key: string, place: 'bin' | 'chute', seed: number) => {
    const r = random(seed), fell = watch(fall(200, place, r), place, r), lines = fell.flatMap((f) => (f.line ? [{ ...f.line, hour: iso(NOW) }] : []))
    const box = new Outbox(Outbox.empty(), () => {}, (body) => ingest(db, key, JSON.parse(JSON.stringify(body)), NOW)); lines.forEach((l) => box.add(l))
    expect(await box.flush()).toBe('sent'); expect(box.state.refused).toBe(0)
    for (const f of fell) if (f.line) expect(f.marks).toBeGreaterThanOrEqual(3)
    return lines.length
  }
  const sent = await run(bin.key, 'bin', 1), after = await totals(db, boss, ids.bin, NOW)
  expect(sent).toBeGreaterThan(80); expect(sent).toBeLessThan(180) // it misses some, on purpose
  expect(after).toMatchObject({ stored: sent, seen: sent }); expect(after.forHauler).toContain(`simulated,${after.lead},`); expect(after.forBuilding.join()).toContain('Mailers, paper or plastic')
  const fell = await run(chute.key, 'chute', 2), down = await totals(db, boss, ids.chute, NOW)
  expect(down).toMatchObject({ stored: fell, seen: fell }); expect(down.forHauler).toBe(after.forHauler); expect(down.forBuilding.join()).toContain('at least')
  await db.close()
})
