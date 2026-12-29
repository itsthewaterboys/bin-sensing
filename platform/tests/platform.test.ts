// One test for each numbered requirement in the PRD draft, run against the real rules and a real database.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addBuilding, addDevice, deleteNow, getBuilding, listDevices, listBuildings, logPickup, recentEntries, recentLines, tapFull, tidy, undo, withdraw, setMyStopWeight, retireDevice, replaceKey } from '../server/buildings'
import { cancelCheck, enterCount, hidden, startCheck, viewCheck } from '../server/checks'
import type { Db } from '../server/db'
import { cityAreas, cityFile, csv, haulerFile, nanoFile, reportFile } from '../server/files'
import { ingest } from '../server/ingest'
import { firstMaterials, materialHistory, materialSet, saveMaterials } from '../server/materials'
import { addPerson, firstOperator, signIn, turnOff, useInvite, viewerFor } from '../server/people'
import { getReport, waiting } from '../server/report'
import { settings } from '../settings'
import { NotFound, Refused } from '../server/rules'
import { addBoss, boss, building, cam, camera, freshDb, hauler, iso, many, msg, on, person, send, utc } from './helpers'

let db: Db
beforeAll(async () => { db = await freshDb(); await addBoss(db) })
afterAll(() => db.close())
// New York is five hours behind UTC in January and February.
const MID = utc('2027-01-15T17:00:00Z')
const FEB = utc('2027-02-03T12:00:00Z')
const JAN = [utc('2027-01-01T05:00:00Z'), utc('2027-02-01T05:00:00Z')] as const

describe('Records coming in', () => {
  it('R1 takes all four sources in one format', async () => {
    const b = await building(db, 'R1')
    const kinds = { camera: cam('paper_mailer', MID), button: { id: 'tap-12345678', source: 'staff_tap', hour: iso(MID) }, scale: { id: 'pick-12345678', source: 'pickup', hour: iso(MID), weight_lb: 24.5 }, package_log: { id: 'tally-12345678', source: 'package_tally', hour: iso(MID), count: 31 } }
    for (const [type, line] of Object.entries(kinds)) {
      const { key } = await addDevice(db, boss, b, { name: type, type, place: 'bin', simulated: false }, JAN[0])
      expect((await ingest(db, key, msg([line]), MID)).status).toBe(200)
    }
    const { report } = await getReport(db, b, '2027-01', MID)
    expect([report.bin.real!.lead, report.taps.length, report.pickups[0].lb, report.packages.real]).toEqual([1, 1, 24.5, 31])
  })
  it('R2 knows the building from the key, and refuses a message that names one', async () => {
    const b = await building(db, 'R2'); const { key } = await camera(db, b, JAN[0])
    expect((await ingest(db, key, { ...msg([cam('paper_mailer', MID)]), building: 'R1' }, MID)).status).toBe(422)
    expect((await ingest(db, key, msg([cam('paper_mailer', MID, { building: 'R1' })]), MID)).status).toBe(422)
    expect((await ingest(db, key, msg([cam('paper_mailer', MID, { place: 'chute' })]), MID)).status).toBe(422)
    expect((await ingest(db, 'bin_wrong', msg(), MID)).status).toBe(401)
    expect((await ingest(db, null, msg(), MID)).status).toBe(401)
  })
  it('refuses images, minutes, future and very old hours, and never repeats the value back', async () => {
    const b = await building(db, 'R2b'); const { key } = await camera(db, b, JAN[0])
    for (const bad of [{ image: 'data:image/png;base64,SECRET' }, { hour: '2027-01-15T17:12:00Z' }, { hour: iso(utc('2027-01-15T19:00:00Z')) }, { hour: iso(utc('2026-11-01T00:00:00Z')) }, { kind: 'secret_kind' }, { count: 21 }, { confidence: 2 }, { id: 'SECRET'.repeat(20) }, { hour: '2027-02-30T10:00:00Z' }]) {
      const out = await ingest(db, key, msg([cam('paper_mailer', MID), cam('paper_mailer', MID, bad)]), MID)
      expect(out.status, JSON.stringify(bad)).toBe(422)
      expect(JSON.stringify(out.body)).not.toMatch(/SECRET|secret/)
    }
    expect((await getReport(db, b, '2027-01', MID)).report.bin.real!.seen).toBe(0)
  })
  it('R3 counts an item once, however often it arrives', async () => {
    const b = await building(db, 'R3'); const { key } = await camera(db, b, JAN[0])
    const batch = msg(many('paper_mailer', 5, MID))
    await ingest(db, key, batch, MID)
    expect((await ingest(db, key, batch, MID)).body).toMatchObject({ accepted: 0, repeated: 5 })
    await Promise.all([1, 2, 3].map(() => ingest(db, key, batch, MID)))
    expect((await ingest(db, key, msg([batch.items[0], batch.items[0]]), MID)).body).toMatchObject({ accepted: 0 })
    expect((await getReport(db, b, '2027-01', MID)).report.bin.real!.lead).toBe(5)
  })
  it('R4 takes late items and marks the report that changed', async () => {
    const b = await building(db, 'R4'); const { key } = await camera(db, b, JAN[0])
    await send(db, key, many('paper_mailer', 3, MID), MID)
    const feb = utc('2027-02-05T12:00:00Z')
    expect(await getReport(db, b, '2027-01', feb)).toMatchObject({ revision: 1 })
    await send(db, key, many('plastic_mailer', 2, MID), feb, on(MID, +MID + 3 * 3600e3))
    const after = await getReport(db, b, '2027-01', feb)
    expect(after).toMatchObject({ revision: 2, changes: { lines: 2, hours: 3 } })
    expect(after.report.bin.real!.lead).toBe(5)
    await send(db, key, many('plastic_mailer', 1, MID), utc('2027-02-05T12:20:00Z'))
    expect(await getReport(db, b, '2027-01', feb)).toMatchObject({ revision: 2, changes: { lines: 3 } })
  })
  it('R4 marks the change even if nobody had opened the ended month', async () => {
    const b = await building(db, 'R4b'); const { key } = await camera(db, b, JAN[0])
    await send(db, key, many('paper_mailer', 1, MID), utc('2027-02-05T12:00:00Z'))
    expect(await getReport(db, b, '2027-01', utc('2027-02-06T12:00:00Z'))).toMatchObject({ revision: 2, changes: { lines: 1 } })
  })
  it('R5 keeps unsure as its own kind, with no weight', async () => {
    const b = await building(db, 'R5'); const { key } = await camera(db, b, JAN[0])
    await send(db, key, [...many('paper_mailer', 9, MID), cam('unsure', MID)], MID)
    const s = (await getReport(db, b, '2027-01', MID)).report.bin.real!
    expect(s.unsure).toBeCloseTo(0.1); expect(s.weights.unsure).toBeUndefined(); expect(s.lead).toBe(9)
  })
  it('R6 tells an empty bin from a camera that was off', async () => {
    const b = await building(db, 'R6'); const { key } = await camera(db, b, JAN[0])
    const off = [utc('2027-01-10T05:00:00Z'), utc('2027-01-11T05:00:00Z')]
    await send(db, key, [], MID, [...on(JAN[0], off[0]), ...on(off[1], MID)])
    const { report } = await getReport(db, b, '2027-01', MID)
    expect(report.bin.real!.seen).toBe(0)
    expect(report.bin.real!.hours).toMatchObject({ missing: 24, gaps: [{ from: +off[0], to: +off[1], why: 'silent' }] })
  })
})

describe('Building staff', () => {
  it('S1 see only their own building, and a stranger learns nothing', async () => {
    const [x, y] = [await building(db, 'S1x'), await building(db, 'S1y')]
    const staff = await person(db, 's1', 'staff', { buildings: [x.id] })
    expect((await listBuildings(db, staff)).map((b) => b.code)).toEqual(['S1x'])
    const wrong = await getBuilding(db, staff, 'S1y').catch((e) => e), missing = await getBuilding(db, staff, 'nope').catch((e) => e)
    expect(wrong).toBeInstanceOf(NotFound); expect(wrong.message).toBe(missing.message)
    for (const deed of [() => tapFull(db, staff, y, 'tap-s1-0001'), () => recentLines(db, staff, y), () => recentEntries(db, staff, y), () => listDevices(db, staff, y), () => viewCheck(db, staff, y), () => startCheck(db, staff, y, '2027-01-01T00:00', '2027-01-02T00:00', 3)]) await expect(deed()).rejects.toBeInstanceOf(NotFound)
    for (const deed of [() => listDevices(db, staff), () => saveMaterials(db, staff, [], 'x'), () => cityFile(db, staff, '2027-01'), () => logPickup(db, staff, x, 'pick-s1-0001', '5', '2027-01-01T00:00'), () => withdraw(db, staff, x), () => addPerson(db, staff, { signIn: 'zz', label: '', role: 'operator' })]) await expect(async () => deed()).rejects.toBeInstanceOf(Refused)
  })
  it('haulers see reports for the buildings they serve, and never item lines', async () => {
    const [h1, h2] = [await hauler(db, 'H one'), await hauler(db, 'H two')]
    const mine = await building(db, 'H1', { haulerId: h1 }), other = await building(db, 'H2', { haulerId: h2 })
    const v = await person(db, 'h1', 'hauler', { hauler: h1 })
    expect((await listBuildings(db, v)).map((b) => b.code)).toEqual(['H1'])
    await expect(recentLines(db, v, mine)).rejects.toBeInstanceOf(Refused)
    await expect(logPickup(db, v, other, 'pick-h-0001', '5', '2027-01-01T00:00', MID)).rejects.toBeInstanceOf(NotFound)
    await setMyStopWeight(db, v, '33')
    expect((await getBuilding(db, v, 'H1')).stop_weight_lb).toBe(33); expect((await getBuilding(db, boss, 'H2')).stop_weight_lb).toBe(20)
  })
  it('S2 tap “full” once, however often the button is pressed, and undo it', async () => {
    const b = await building(db, 'S2'), staff = await person(db, 's2', 'staff', { buildings: [b.id] })
    await Promise.all([1, 2].map(() => tapFull(db, staff, b, 'tap-s2-0001', MID)))
    const [tap, ...rest] = await recentEntries(db, staff, b, MID)
    expect(rest).toEqual([]); expect(tap.can_undo).toBe(true)
    await undo(db, staff, b, tap.id, MID)
    expect((await getReport(db, b, '2027-01', MID)).report.taps).toEqual([])
    await expect(undo(db, staff, b, tap.id, MID)).rejects.toBeInstanceOf(Refused)
  })
  it('S3, S4 and S5: a blind guess, two separate counts, and a recount when they disagree', async () => {
    const b = await building(db, 'S3'); const { key } = await camera(db, b, JAN[0])
    const [one, two, three] = [await person(db, 's3a', 'staff', { buildings: [b.id] }), await person(db, 's3b', 'staff', { buildings: [b.id] }), await person(db, 's3c', 'staff', { buildings: [b.id] })]
    await send(db, key, [...many('paper_mailer', 40, utc('2027-01-14T17:00:00Z')), ...many('plastic_mailer', 10, utc('2027-01-14T17:00:00Z'))], MID)
    await startCheck(db, one, b, '2027-01-14T00:00', '2027-01-15T00:00', 30, MID)
    expect(await hidden(db, one, b)).toBe(true); expect(await hidden(db, boss, b)).toBe(false)
    const c = (paper: number, plastic: number) => ({ paper_mailer: paper, plastic_mailer: plastic, plastic_bag: 0 })
    expect(await enterCount(db, one, b, c(60, 0), MID)).toBe('waiting')
    const seen = await viewCheck(db, two, b)
    expect(seen).toMatchObject({ counted: 1, mine: null }); expect(JSON.stringify({ ...seen, id: '', building_id: '' })).not.toMatch(/\b60\b|guess/) // a random id can hold a 60
    await expect(enterCount(db, one, b, c(60, 0), MID)).rejects.toThrow(/second person/)
    expect(await enterCount(db, two, b, c(0, 60), MID)).toBe('recount') // same total, different kinds
    expect(await enterCount(db, three, b, c(50, 12), MID)).toBe('waiting')
    expect(await enterCount(db, one, b, c(51, 12), MID)).toBe('done')
    const [check] = (await getReport(db, b, '2027-01', MID)).report.checks
    expect(check).toMatchObject({ handLead: 62.5, cameraLead: 50, guess: 30, off: 0.2, enough: true, passes: true, simulated: false, under: { paper_mailer: 10.5, plastic_mailer: 2 } })
    expect(await hidden(db, one, b)).toBe(false)
  })
  it('S4 a camera that can’t tell mailers apart is compared by the total, and nobody is asked for that kind', async () => {
    const b = await building(db, 'S4m'); const { key } = await camera(db, b, JAN[0])
    const [one, two] = [await person(db, 's4a', 'staff', { buildings: [b.id] }), await person(db, 's4b', 'staff', { buildings: [b.id] })]
    await send(db, key, [...many('mailer', 50, utc('2027-01-14T17:00:00Z')), ...many('plastic_bag', 3, utc('2027-01-14T17:00:00Z'))], MID, on(JAN[0], MID))
    await startCheck(db, one, b, '2027-01-14T00:00', '2027-01-15T00:00', 30, MID)
    const c = { paper_mailer: 40, plastic_mailer: 20, plastic_bag: 1 }
    await expect(enterCount(db, one, b, { ...c, mailer: 0 }, MID)).rejects.toBeInstanceOf(Refused)
    await enterCount(db, one, b, c, MID); expect(await enterCount(db, two, b, c, MID)).toBe('done')
    const { report } = await getReport(db, b, '2027-01', MID), [check] = report.checks
    expect(check).toMatchObject({ handLead: 60, cameraLead: 50, passes: true, over: { plastic_bag: 2 }, camera: { mailer: 50 } }); expect(check.under).toEqual({}); expect(check.hand).not.toHaveProperty('mailer')
    expect(report.bin.real!.lead).toBe(50); expect(report.bin.real!.lb[0]).toBeCloseTo((50 * 15) / 453.59237, 6); expect(report.bin.real!.lb[1]).toBeCloseTo((50 * 71) / 453.59237, 6)
    expect(await nanoFile(db, boss, '2027-01', FEB)).toMatch(/S4m,New York City,2027-01,real,"?Mailers, paper or plastic"?,50,/)
    expect(await nanoFile(db, boss, '2027-01', FEB)).not.toMatch(/S4m,.*,Paper mailers,/) // it never said none were paper
  })
  it('a real camera installed during the hour of the count is still the one compared', async () => {
    const b = await building(db, 'RV1'), at = (min: number) => new Date(+MID + min * 60e3), { key } = await camera(db, b, at(5)); await send(db, key, many('mailer', 6, MID), at(6))
    const [one, two] = [await person(db, 'rv1a', 'staff', { buildings: [b.id] }), await person(db, 'rv1b', 'staff', { buildings: [b.id] })]
    await startCheck(db, one, b, '2027-01-15T12:00', '2027-01-15T12:00', 5, at(10)); for (const p of [one, two]) await enterCount(db, p, b, { paper_mailer: 4, plastic_mailer: 3, plastic_bag: 0 }, at(11))
    expect((await getReport(db, b, '2027-01', at(12))).report.checks[0]).toMatchObject({ simulated: false, cameraLead: 6, handLead: 7 })
  })
  it('items that arrive after a pickup in the same hour are waiting for the next one', async () => {
    const b = await building(db, 'RV2'), at = (min: number) => new Date(+MID + min * 60e3), { key } = await camera(db, b, JAN[0]); await send(db, key, many('mailer', 6, MID), at(5))
    await logPickup(db, boss, b, 'pick-rv2-0001', '1.2', '2027-01-15T12:00', at(10)); expect((await waiting(db, b, at(11)))!.lead).toBe(0)
    await send(db, key, many('mailer', 2, MID), at(20)); expect((await waiting(db, b, at(21)))!.lead).toBe(2); expect((await waiting(db, b, at(70)))!.lead).toBe(2)
  })
  it('a late item updates a hand count that is already finished', async () => {
    const b = await building(db, 'S3b'); const { key } = await camera(db, b, JAN[0])
    const [one, two] = [await person(db, 's3d', 'staff', { buildings: [b.id] }), await person(db, 's3e', 'staff', { buildings: [b.id] })]
    await startCheck(db, one, b, '2027-01-14T00:00', '2027-01-15T00:00', 1, MID)
    for (const p of [one, two]) await enterCount(db, p, b, { paper_mailer: 4, plastic_mailer: 0, plastic_bag: 0 }, MID)
    await send(db, key, many('paper_mailer', 4, utc('2027-01-14T17:00:00Z')), MID)
    expect((await getReport(db, b, '2027-01', MID)).report.checks[0]).toMatchObject({ cameraLead: 4, off: 0, passes: null })
  })
  it('keeps two bags apart when they change within one hour', async () => {
    const b = await building(db, 'S3e'); const { key } = await camera(db, b, JAN[0])
    const pair = [await person(db, 's3g', 'staff', { buildings: [b.id] }), await person(db, 's3h', 'staff', { buildings: [b.id] })]
    const at = (min: number) => new Date(+MID + min * 60e3), hour = '2027-01-15T12:00'
    const count = async (n: number, from: string, min: number) => { await startCheck(db, pair[0], b, from, hour, n, at(min)); for (const p of pair) await enterCount(db, p, b, { paper_mailer: n, plastic_mailer: 0, plastic_bag: 0 }, at(min + 1)) }
    await send(db, key, many('paper_mailer', 5, MID), at(5)); await count(5, '2027-01-15T00:00', 10)
    await send(db, key, many('paper_mailer', 3, MID), at(20)); await count(3, hour, 30)
    await send(db, key, many('paper_mailer', 9, MID), at(40))
    expect((await getReport(db, b, '2027-01', at(50))).report.checks.map((c) => [c.handLead, c.cameraLead])).toEqual([[5, 5], [3, 3]])
  })
  it('drops a hand count nobody finished, before its lines are deleted', async () => {
    const b = await building(db, 'S3x'), one = await person(db, 's3x', 'staff', { buildings: [b.id] }), day = (n: number) => new Date(+MID + n * 86400e3)
    await startCheck(db, one, b, '2027-01-14T00:00', '2027-01-15T00:00', 1, MID)
    expect(await viewCheck(db, one, b, day(6))).toBeTruthy(); expect(await viewCheck(db, one, b, day(8))).toBeNull()
    await expect(enterCount(db, one, b, { paper_mailer: 1, plastic_mailer: 0, plastic_bag: 0 }, day(60))).rejects.toThrow(/no hand count/)
    await startCheck(db, one, b, '2027-01-22T00:00', '2027-01-23T00:00', 1, day(8))
    const r = settings.rules; expect(r.keepLinesDays).toBeGreaterThanOrEqual(r.lateDays + r.checkDays + 31)
  })
  it('refuses odd numbers in a hand count, and lets staff cancel', async () => {
    const b = await building(db, 'S3c'), one = await person(db, 's3f', 'staff', { buildings: [b.id] })
    await startCheck(db, one, b, '2027-01-14T00:00', '2027-01-15T00:00', 1, MID)
    for (const bad of [-1, 1.5, NaN, '3', 1e9]) await expect(enterCount(db, one, b, { paper_mailer: bad, plastic_mailer: 0, plastic_bag: 0 }, MID)).rejects.toBeInstanceOf(Refused)
    await expect(enterCount(db, one, b, { paper_mailer: 1 }, MID)).rejects.toBeInstanceOf(Refused)
    await cancelCheck(db, one, b); expect(await viewCheck(db, one, b)).toBeNull()
  })
})

describe('The monthly report', () => {
  const full = async (code: string, paper: number, o: { off?: number; stop?: number; simulated?: boolean } = {}) => {
    const b = await building(db, code, { haulerId: await hauler(db, `H ${code}`, o.stop ?? 20) }); const { key } = await camera(db, b, JAN[0], { simulated: o.simulated })
    await send(db, key, many('paper_mailer', paper, MID), MID, on(+JAN[0] + (o.off ?? 0) * 3600e3, MID))
    return { b, key, saved: await getReport(db, b, '2027-01', MID) }
  }
  it('M1 answers worth, close, not yet, and can’t say when too much is missing', async () => {
    // 34 to 71 g each: 300 is 22.5 to 47 lb, 200 is 15 to 31 lb, 100 is 7.5 to 15.7 lb.
    expect((await full('M1a', 300)).saved.report.answer).toBe('worth')
    expect((await full('M1b', 200)).saved.report.answer).toBe('close')
    expect((await full('M1c', 100)).saved.report.answer).toBe('not_yet')
    expect((await full('M1d', 100, { off: 72 })).saved.report.answer).toBe('unknown')
  })
  it('M2 the weight can be worked out by hand', async () => {
    const { saved } = await full('M2', 200)
    expect(saved.report.bin.real!.lb[0]).toBeCloseTo((200 * 34) / 453.59237, 6); expect(saved.report.bin.real!.lb[1]).toBeCloseTo((200 * 71) / 453.59237, 6)
  })
  it('M5 shows taps and weighed pickups', async () => {
    const { b } = await full('M5', 10); const h = await person(db, 'm5', 'hauler', { hauler: b.hauler_id! })
    await logPickup(db, h, b, 'pick-m5-0001', '12.5', '2027-01-10T09:00', MID); await logPickup(db, boss, b, 'pick-m5-0002', '8', '2027-01-12T09:00', MID)
    expect((await getReport(db, b, '2027-01', MID)).report.pickups.map((p) => p.lb)).toEqual([12.5, 8])
    for (const bad of ['0', '-3', '1e3', '9999', 'abc', '']) await expect(logPickup(db, h, b, 'pick-m5-0003', bad, '2027-01-10T09:00', MID)).rejects.toBeInstanceOf(Refused)
    await expect(logPickup(db, h, b, 'pick-m5-0004', '5', '2027-01-20T09:00', MID)).rejects.toThrow(/future/)
  })
  it('M6 never adds simulated and real together, and the mark can’t be removed', async () => {
    const { b } = await full('M6', 10); const sim = await camera(db, b, JAN[0], { simulated: true })
    await send(db, sim.key, many('paper_mailer', 900, MID), MID)
    const { report } = await getReport(db, b, '2027-01', MID)
    expect([report.basis, report.bin.real!.lead, report.bin.simulated!.lead, report.answer]).toEqual(['real', 10, 900, 'not_yet'])
    await expect(db.q('update records set simulated = false where device_id = $1', [sim.id])).rejects.toThrow(/simulated/)
    await expect(db.q('update devices set simulated = false where id = $1', [sim.id])).rejects.toThrow(/simulated/)
  })
  it('M7 exports a file no spreadsheet will run', () => {
    expect(csv([['=1+1', '@x', 'a,b', 'say "hi"', -2, '-2']])).toBe('\uFEFF\'=1+1,\'@x,"a,b","say ""hi""",-2,\'-2\r\n')
  })
  it('exports real and simulated on separate rows', async () => {
    const { b } = await full('M7', 10); const sim = await camera(db, b, JAN[0], { simulated: true }); await send(db, sim.key, many('paper_mailer', 7, MID), MID)
    const file = reportFile(await getReport(db, b, '2027-01', MID))
    expect(file).toMatch(/bin,Paper mailers,real,10,/); expect(file).toMatch(/bin,Paper mailers,simulated,7,/)
  })
  it('keeps months in the building’s own time zone, through the clock change', async () => {
    const b = await building(db, 'TZ'); const { key } = await camera(db, b, utc('2027-03-01T05:00:00Z'))
    const [first, last] = [utc('2027-03-01T05:00:00Z'), utc('2027-04-01T03:00:00Z')]
    await send(db, key, [cam('paper_mailer', first), cam('paper_mailer', last), cam('paper_mailer', utc('2027-04-01T04:00:00Z'))], utc('2027-04-01T06:00:00Z'), on(first, +last + 3600e3))
    const { report } = await getReport(db, b, '2027-03', utc('2027-04-02T06:00:00Z'))
    expect(report.bin.real!.lead).toBe(2); expect(report.bin.real!.hours).toMatchObject({ total: 743, missing: 0 })
  })
})

describe('Stops', () => {
  const T = (d: number, h = 12) => utc(`2027-01-${String(d).padStart(2, '0')}T${h}:00:00Z`)
  it('H1 counts what went in since the last pickup, not the hour of it, and starts over at the next one', async () => {
    const b = await building(db, 'ST1', { haulerId: await hauler(db, 'H ST1', 5) }); const { key } = await camera(db, b, JAN[0])
    await send(db, key, [...many('paper_mailer', 40, T(5)), ...many('paper_mailer', 7, T(10)), ...many('paper_mailer', 100, T(12)), ...many('plastic_bag', 9, T(12))], MID, on(JAN[0], MID))
    expect(await waiting(db, b, MID)).toMatchObject({ lead: 147, pickedUp: false, answer: 'worth', stopLb: 5 })
    await logPickup(db, boss, b, 'pick-h1-0001', '9', '2027-01-10T07:00', MID) // noon in UTC
    const w = (await waiting(db, b, MID))!
    expect(w).toMatchObject({ lead: 100, pickedUp: true, simulated: false, missing: 0, answer: 'worth' }); expect(w.lb[0]).toBeCloseTo((100 * 34) / 453.59237, 6)
    await logPickup(db, boss, b, 'pick-h1-0002', '8', '2027-01-15T11:00', MID)
    expect(await waiting(db, b, MID)).toMatchObject({ lead: 0, lb: [0, 0] })
    await undo(db, boss, b, (await recentEntries(db, boss, b, MID))[0].id, MID); expect((await waiting(db, b, MID))!.lead).toBe(100)
  })
  it('H2 keeps real and simulated apart, ignores the chute, and says when it can’t tell', async () => {
    const b = await building(db, 'ST2'); const sim = await camera(db, b, JAN[0], { simulated: true }), chute = await camera(db, b, JAN[0], { place: 'chute', simulated: true })
    await send(db, sim.key, many('paper_mailer', 10, MID), MID); await send(db, chute.key, many('paper_mailer', 500, MID), MID)
    expect(await waiting(db, b, MID)).toMatchObject({ simulated: true, lead: 10, answer: 'unknown' })
    const real = await camera(db, b, JAN[0]); await send(db, real.key, many('paper_mailer', 3, MID), MID, on(JAN[0], MID))
    expect(await waiting(db, b, MID)).toMatchObject({ simulated: false, lead: 3, answer: 'not_yet' })
    const only = await building(db, 'ST2c'); await camera(db, only, JAN[0], { place: 'chute' }); expect(await waiting(db, only, MID)).toBeNull()
  })
  it('H3 gives a hauler a file with its own buildings only', async () => {
    const one = await hauler(db, 'H H3', 20), b = await building(db, 'H3', { haulerId: one }), other = await building(db, 'H3x', { haulerId: await hauler(db, 'H H3x', 20) })
    for (const x of [b, other]) await send(db, (await camera(db, x, JAN[0])).key, many('paper_mailer', 2, MID), MID)
    const file = await haulerFile(db, await person(db, 'h3', 'hauler', { hauler: one }), '2027-01', MID)
    expect(file).toMatch(/\nH3,/); expect(file).not.toMatch(/\nH3x,/)
    await expect(haulerFile(db, await person(db, 'h3s', 'staff', { buildings: [b.id] }), '2027-01', MID)).rejects.toBeInstanceOf(Refused)
  })
  it('narrows the record to a place or to unsure items, and counts items by hour of the day', async () => {
    const b = await building(db, 'H4'), bin = await camera(db, b, JAN[0]), chute = await camera(db, b, JAN[0], { place: 'chute' })
    await send(db, bin.key, [cam('paper_mailer', MID), cam('unsure', MID)], MID); await send(db, chute.key, [cam('closed_bag', MID)], MID)
    const kinds = async (show: 'all' | 'bin' | 'chute' | 'unsure') => (await recentLines(db, boss, b, 40, show)).map((l) => l.kind).sort()
    expect([await kinds('all'), await kinds('bin'), await kinds('chute'), await kinds('unsure')]).toEqual([['closed_bag', 'paper_mailer', 'unsure'], ['paper_mailer', 'unsure'], ['closed_bag'], ['unsure']])
    const { busy } = (await getReport(db, b, '2027-01', MID)).report.bin.real!; expect([busy![12], busy!.reduce((x, y) => x + y, 0)]).toEqual([2, 2]) // 17:00 UTC is noon in New York
  })
})

describe('WSTED operator', () => {
  it('W2 flags a camera quiet for a day', async () => {
    const b = await building(db, 'W2'); const { key } = await camera(db, b, JAN[0]); await send(db, key, [], MID)
    const quiet = async (hours: number) => (await listDevices(db, boss, b, new Date(+MID + hours * 3600e3)))[0].quiet
    expect([await quiet(23), await quiet(25)]).toEqual([false, true])
  })
  it('W3 one camera per place, retired keys stop, replaced keys stop', async () => {
    const b = await building(db, 'W3'); const first = await camera(db, b, JAN[0])
    await expect(camera(db, b, JAN[0])).rejects.toThrow(/count twice/)
    const key = await replaceKey(db, boss, first.id)
    expect((await ingest(db, first.key, msg(), MID)).status).toBe(401); expect((await ingest(db, key, msg(), MID)).status).toBe(200)
    await retireDevice(db, boss, first.id, MID); expect((await ingest(db, key, msg(), MID)).status).toBe(403)
    await camera(db, b, MID)
    expect(JSON.stringify(await db.q('select * from devices where building_id = $1', [b.id]))).not.toContain(key)
  })
  it('W4 a new weight leaves finished reports as they were', async () => {
    const b = await building(db, 'W4'); const { key } = await camera(db, b, JAN[0]); await send(db, key, many('paper_mailer', 100, MID), MID)
    const feb = utc('2027-02-03T12:00:00Z'), before = (await getReport(db, b, '2027-01', feb)).report.bin.real!.lb
    const { materials } = await materialSet(db)
    await expect(saveMaterials(db, boss, materials.slice(1), 'x')).rejects.toThrow(/not removed/)
    await saveMaterials(db, boss, [...materials.map((m) => (m.key === 'paper_mailer' ? { ...m, grams: { small: [1, 2], medium: [1, 2], large: [1, 2] } } : m)), { key: 'foam_mailer', name: 'Foam mailer', plural: 'Foam mailers', lead: true, grams: { small: [5, 6], medium: [5, 6], large: [5, 6] } }], 'Weighed our own')
    await send(db, key, [...many('paper_mailer', 100, MID), cam('foam_mailer', MID)], feb) // late, so the old report is worked out again
    const after = await getReport(db, b, '2027-01', feb)
    expect(after.revision).toBe(2); expect(after.report.bin.real!.lb[0]).toBeCloseTo(before[0] * 2, 6)
    await saveMaterials(db, boss, [...materials, { ...(await materialSet(db)).materials.at(-1)!, retired: true }], 'Back again')
  })
  it('W4 an update adds a new kind to an older list once, and keeps the operator’s own weights', async () => {
    const own = await freshDb(); await addBoss(own)
    const old = settings.materials.filter((m) => m.key !== 'mailer').map((m) => (m.key === 'plastic_bag' ? { ...m, name: 'Thin bag', retired: true } : m))
    await own.q('delete from material_sets'); await own.q(`insert into material_sets (changed_by, note, materials) values ('WSTED', 'Ours', $1::jsonb)`, [JSON.stringify(old)])
    await firstMaterials(own); await firstMaterials(own)
    const [now, before, ...rest] = await materialHistory(own, boss)
    expect(rest).toEqual([]); expect(before.materials).toEqual(old); expect(now.materials).toEqual([...old, settings.materials.find((m) => m.key === 'mailer')]); expect(now.note).toBe('Added with an update: Mailer, paper or plastic')
    await own.close()
  })
  it('W5 the city file holds back small and lopsided areas', async () => {
    const make = async (area: string, counts: number[]) => { for (const [i, n] of counts.entries()) { const b = await building(db, `${area}${i}`, { area }); const { key } = await camera(db, b, JAN[0]); await send(db, key, many('paper_mailer', n, MID), MID) } }
    await make('W5a', [10, 10, 10, 10, 10]); await make('W5b', [10, 10, 10, 10]); await make('W5c', [100, 10, 10, 10, 10]); await make('W5d', [10, 10, 10, 10, 0])
    const rows = Object.fromEntries((await cityAreas(db, boss, '2027-01', FEB)).map((a) => [a.area, a]))
    expect(rows.W5a.held).toBeNull(); expect(rows.W5a.kinds.find((k) => k.name === 'Paper mailers')!.n).toBe(50)
    expect(rows.W5b.held).toMatch(/Fewer/); expect(rows.W5c.held).toMatch(/half/); expect(rows.W5d.held).toMatch(/Fewer/)
    const file = await cityFile(db, boss, '2027-01', FEB); expect(file).not.toMatch(/W5a0|W5c0/)
    expect(await nanoFile(db, boss, '2027-01', FEB)).toMatch(/W5a0,New York City,2027-01,real,Paper mailers,10,/)
  })
  it('W5 makes no shared files while the month is open', async () => { await expect(cityFile(db, boss, '2027-01', MID)).rejects.toThrow(/month has ended/) })
  it('W6 leaving stops the device, hides the building and deletes its data', async () => {
    const h = await hauler(db, 'H W6'), b = await building(db, 'W6', { haulerId: h }); const { key } = await camera(db, b, JAN[0]); await send(db, key, many('paper_mailer', 3, MID), MID)
    const staff = await person(db, 'w6', 'staff', { buildings: [b.id] }), v = await person(db, 'w6h', 'hauler', { hauler: h })
    await tapFull(db, staff, b, 'tap-w6-00001', MID); await getReport(db, b, '2027-01', utc('2027-02-02T12:00:00Z'))
    await withdraw(db, boss, b, MID)
    expect((await ingest(db, key, msg([cam('paper_mailer', MID)]), MID)).status).toBe(403)
    for (const p of [staff, v]) await expect(getBuilding(db, p, 'W6')).rejects.toBeInstanceOf(NotFound)
    expect(await nanoFile(db, boss, '2027-01', FEB)).not.toMatch(/W6/)
    await tidy(db, new Date(+MID + 29 * 86400e3), true); expect((await db.q('select 1 from buildings where id = $1', [b.id])).length).toBe(1)
    await tidy(db, new Date(+MID + 31 * 86400e3), true)
    for (const t of ['records', 'reports', 'consents', 'devices', 'person_buildings', 'changes']) expect(await db.q(`select 1 from ${t} where building_id = $1`, [b.id]), t).toEqual([])
    expect(await db.q(`select 1 from people where sign_in = 'w6'`)).toEqual([])
    await expect(deleteNow(db, boss, await building(db, 'W6b'), 'W6b')).rejects.toThrow(/consent first/)
  })
})

describe('The chute', () => {
  it('C1 to C4: its own place, closed bags counted, and never part of the answer', async () => {
    const b = await building(db, 'C1', { haulerId: await hauler(db, 'H C1') })
    const bin = await camera(db, b, JAN[0]), chute = await camera(db, b, JAN[0], { place: 'chute', simulated: true })
    await send(db, bin.key, many('paper_mailer', 10, MID), MID, on(JAN[0], MID)); await send(db, chute.key, [...many('paper_mailer', 900, MID), ...many('closed_bag', 40, MID)], MID)
    const { report } = await getReport(db, b, '2027-01', MID)
    expect(report.answer).toBe('not_yet'); expect(report.bin.real!.lead).toBe(10)
    expect(report.chute.simulated!.counts).toMatchObject({ paper_mailer: 900, closed_bag: 40 }); expect(report.chute.simulated!.weights.closed_bag).toBeUndefined()
    expect(reportFile(await getReport(db, b, '2027-01', MID))).toMatch(/chute,Paper mailers,simulated,900,[\d.]+,,,at least/)
  })
})

describe('Keeping and deleting', () => {
  it('deletes item lines after 90 days but keeps the month’s report and pickups', async () => {
    const own = await freshDb(); await addBoss(own)
    const b = await building(own, 'K1'); const { key } = await camera(own, b, JAN[0]); await send(own, key, many('paper_mailer', 4, MID), MID, on(JAN[0], MID))
    await logPickup(own, boss, b, 'pick-k1-0001', '9', '2027-01-10T09:00', MID)
    const later = utc('2027-04-20T12:00:00Z'); await tidy(own, later, true)
    expect((await own.q(`select 1 from records where source = 'camera'`)).length).toBe(0); expect((await own.q(`select 1 from records where source = 'pickup'`)).length).toBe(1); expect((await own.q('select 1 from health')).length).toBe(0)
    const kept = await getReport(own, b, '2027-01', later); expect(kept.revision).toBe(1); expect(kept.report.bin.real!.lead).toBe(4)
    await own.close()
  })
  it('refuses items from before the building agreed, and a promise dated in the future', async () => {
    const b = await building(db, 'K3', { agreedOn: '2027-01-10' }); const { key } = await camera(db, b, JAN[0])
    const out = await ingest(db, key, msg([cam('paper_mailer', MID), cam('paper_mailer', utc('2027-01-10T04:00:00Z'))]), MID)
    expect(out).toMatchObject({ status: 422, body: { lines: [{ where: 'items.1.hour' }] } })
    expect((await ingest(db, key, msg([cam('paper_mailer', utc('2027-01-10T05:00:00Z'))]), MID)).status).toBe(200)
    await expect(addBuilding(db, boss, { code: 'K4', city: 'nyc', area: 'A', homes: 5, madeUp: true, agreedOn: '2027-01-16', shareCity: false, shareNano: false }, MID)).rejects.toThrow(/future/)
  })
  it('takes late pickups that arrive together', async () => {
    const b = await building(db, 'K5'); await getReport(db, b, '2027-01', FEB)
    await Promise.all(Array.from({ length: 12 }, (_, i) => logPickup(db, boss, b, `pick-k5-${i}-xxxx`, '2', '2027-01-20T10:00', FEB)))
    expect((await getReport(db, b, '2027-01', FEB)).report.pickups.length).toBe(12)
  })
  it('refuses records from a building with no consent', async () => {
    const b = await building(db, 'K2'); const { key } = await camera(db, b, JAN[0])
    await db.q('update consents set ended_on = now() where building_id = $1', [b.id])
    expect((await ingest(db, key, msg([cam('paper_mailer', MID)]), MID)).status).toBe(403)
    await expect(tapFull(db, boss, b, 'tap-k2-0001', MID)).rejects.toThrow(/not agreed/)
  })
})

describe('Sign-ins', () => {
  it('sets up once, invites work once, and too many tries stop', async () => {
    const own = await freshDb()
    const op = (await viewerFor(own, await firstOperator(own, 'first', 'long enough pw')))!
    expect(op.role).toBe('operator'); await expect(firstOperator(own, 'second', 'long enough pw')).rejects.toThrow(/already set up/)
    await addBuilding(own, op, { code: 'P1', city: 'atl', area: 'A', homes: 5, madeUp: true, agreedOn: '2027-01-01', shareCity: false, shareNano: false }, MID)
    const b = await getBuilding(own, op, 'P1')
    const code = await addPerson(own, op, { signIn: 'Super-1', label: 'Super', role: 'staff', buildingIds: [b.id] })
    await expect(useInvite(own, code, 'short')).rejects.toThrow(/10 characters/)
    const staff = (await viewerFor(own, await useInvite(own, code, 'another long pw')))!
    expect(staff.buildingIds).toEqual([b.id]); await expect(useInvite(own, code, 'another long pw')).rejects.toThrow(/used/)
    const s = await signIn(own, 'super-1', 'another long pw', '1'); expect(await viewerFor(own, s)).toBeTruthy()
    await turnOff(own, op, staff.id); expect(await viewerFor(own, s)).toBeNull(); await expect(signIn(own, 'super-1', 'another long pw', '1')).rejects.toThrow(/don’t match/)
    for (let i = 0; i < 8; i++) await signIn(own, 'first', 'wrong', '2').catch(() => {})
    await expect(signIn(own, 'first', 'long enough pw', '2')).rejects.toThrow(/Too many/)
    expect(JSON.stringify(await own.q('select * from people'))).not.toMatch(/long enough|another long/)
    await own.close()
  })
})
