// Buildings, what staff and haulers log about them, devices, consent and leaving.
import { randomBytes } from 'node:crypto'
import { settings } from '../settings'
import type { Db } from './db'
import { hash } from './ingest'
import { BUILDING, getReport, revise, type Building } from './report'
import { NotFound, Refused, must, reaches, type Viewer } from './rules'
import { dayOf, floorHour, fromLocal, HOUR, monthOf } from './time'

const clean = (s: unknown, max: number) => String(s ?? '').trim().replace(/\s+/g, ' ').slice(0, max)

export async function getBuilding(db: Db, viewer: Viewer, code: string): Promise<Building> {
  if (!/^[A-Za-z0-9-]{1,12}$/.test(code)) throw new NotFound('We couldn’t find that building.')
  const [b] = await db.q<Building>(`${BUILDING} where b.code = $1`, [code])
  if (!b || !reaches(viewer, b)) throw new NotFound('We couldn’t find that building.')
  return b
}
export async function listBuildings(db: Db, viewer: Viewer): Promise<Building[]> {
  return (await db.q<Building>(`${BUILDING} order by b.code`)).filter((b) => reaches(viewer, b))
}

// ---- Things people log. Each carries its own code from the page, so a double tap counts once.
const goodId = (id: string) => { if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw new Refused('Reload the page and try again.'); return id }
async function agreed(db: Db, b: Building) {
  if (b.withdrawn_at || !(await db.q('select 1 from consents where building_id = $1 and ended_on is null', [b.id])).length) throw new Refused('This building has not agreed to take part, so nothing was saved.')
}
async function log(db: Db, viewer: Viewer, b: Building, id: string, source: 'staff_tap' | 'pickup', hour: Date, weight: number | null, now: Date) {
  await db.tx(async (t) => {
    await t.q('select id from buildings where id = $1 for update', [b.id]) // one at a time, or two late pickups would wait on each other forever
    await agreed(t, b)
    const month = monthOf(hour, b.timezone)
    if (month < monthOf(now, b.timezone)) await getReport(t, b, month, now)
    const added = await t.q(
      `insert into records (building_id, person_id, line_id, source, count, hour, weight_lb, simulated, received_at) values ($1, $2, $3, $4, 1, $5, $6, $7, $8) on conflict do nothing returning id`,
      [b.id, viewer.id, goodId(id), source, hour, weight, b.made_up, now])
    if (added.length) await revise(t, b, month, { other: [source === 'pickup' ? 'a pickup was added' : 'a “full” tap was added'] }, now)
  })
}
export async function tapFull(db: Db, viewer: Viewer, b: Building, id: string, now = new Date()) {
  must(viewer, 'tap full', b)
  return log(db, viewer, b, id, 'staff_tap', floorHour(now), null, now)
}
export async function logPickup(db: Db, viewer: Viewer, b: Building, id: string, weight: unknown, at: string, now = new Date()) {
  must(viewer, 'log pickup', b)
  const lb = typeof weight === 'string' && /^\d{1,4}(\.\d{1,2})?$/.test(weight.trim()) ? Number(weight) : NaN
  if (!(lb > 0 && lb <= 2000)) throw new Refused('Write the weight in pounds, such as 24.5.')
  const hour = fromLocal(at, b.timezone)
  if (!hour) throw new Refused('Choose the day and hour of the pickup.')
  if (+hour > +now) throw new Refused('A pickup can’t be in the future.')
  if (+hour < +now - settings.rules.lateDays * 24 * HOUR) throw new Refused(`Pickups can be added for ${settings.rules.lateDays} days.`)
  await log(db, viewer, b, id, 'pickup', hour, lb, now)
}
export type Entry = { id: string; source: 'staff_tap' | 'pickup'; hour: Date; weight_lb: number | null; simulated: boolean; can_undo: boolean }
export async function recentEntries(db: Db, viewer: Viewer, b: Building, now = new Date()): Promise<Entry[]> {
  must(viewer, 'see report', b)
  return db.q<Entry>(
    `select id, source, hour, weight_lb, simulated, device_id is null and received_at > $2 and (source = 'pickup') = $3 as can_undo from records
     where building_id = $1 and source in ('staff_tap', 'pickup') and undone_at is null order by hour desc, received_at desc limit 12`,
    [b.id, new Date(+now - settings.rules.undoHours * HOUR), viewer.role !== 'staff'])
}
export async function undo(db: Db, viewer: Viewer, b: Building, recordId: string, now = new Date()) {
  must(viewer, 'see report', b)
  await db.tx(async (t) => {
    const [r] = await t.q<{ source: string; hour: Date }>(
      `select source, hour from records where id::text = $1 and building_id = $2 and undone_at is null and device_id is null and source in ('staff_tap', 'pickup') and received_at > $3 for update`,
      [recordId, b.id, new Date(+now - settings.rules.undoHours * HOUR)])
    if (!r) throw new Refused('That can’t be undone any more.')
    must(viewer, r.source === 'pickup' ? 'log pickup' : 'tap full', b)
    await t.q('update records set undone_at = $2 where id::text = $1', [recordId, now])
    await revise(t, b, monthOf(r.hour, b.timezone), { other: [r.source === 'pickup' ? 'a pickup was taken back' : 'a “full” tap was taken back'] }, now)
  })
}
export type LogLine = { id: string; hour: Date; place: 'bin' | 'chute'; kind: string; size: string; count: number; confidence: number; model: string; simulated: boolean; late: boolean }
export const SHOW = ['all', 'bin', 'chute', 'unsure'] as const
export async function recentLines(db: Db, viewer: Viewer, b: Building, limit = 40, show: (typeof SHOW)[number] = 'all') {
  must(viewer, 'see lines', b)
  return db.q<LogLine>(
    `select id, hour, place, kind, size, count, confidence, model, simulated, received_at > hour + interval '3 hours' as late from records
     where building_id = $1 and source = 'camera' and ($3 = 'all' or place = $3 or kind = $3) order by hour desc, received_at desc, id limit $2`, [b.id, limit, show])
}

// ---- Devices
export type DeviceRow = { id: string; building_id: string; code: string; name: string; type: string; place: 'bin' | 'chute' | null; simulated: boolean; installed_at: Date; retired_at: Date | null; last_seen_at: Date | null; waiting: number; quiet: boolean }
export async function listDevices(db: Db, viewer: Viewer, b?: Building, now = new Date()): Promise<DeviceRow[]> {
  if (b) must(viewer, 'see device', b); else must(viewer, 'run')
  return db.q<DeviceRow>(
    `select d.id, d.building_id, b.code, d.name, d.type, d.place, d.simulated, d.installed_at, d.retired_at, d.last_seen_at, d.waiting,
     d.retired_at is null and d.type = 'camera' and coalesce(d.last_seen_at, d.installed_at) < $1 as quiet
     from devices d join buildings b on b.id = d.building_id where ($2::uuid is null or d.building_id = $2) and b.withdrawn_at is null
     order by d.retired_at nulls first, quiet desc, b.code, d.place`, [new Date(+now - settings.rules.quietHours * HOUR), b?.id ?? null])
}
const newKey = () => `bin_${randomBytes(32).toString('base64url')}`
export async function addDevice(db: Db, viewer: Viewer, b: Building, d: { name: string; type: string; place: string; simulated: boolean }, now = new Date()) {
  must(viewer, 'run')
  if (!['camera', 'button', 'scale', 'package_log'].includes(d.type)) throw new Refused('Choose what the device is.')
  if (d.type === 'camera' && !['bin', 'chute'].includes(d.place)) throw new Refused('Choose whether the camera watches the bin or the chute.')
  await agreed(db, b)
  const key = newKey()
  const rows = await db.q<{ id: string }>(
    `insert into devices (building_id, name, type, place, simulated, key_hash, installed_at) values ($1, $2, $3, $4, $5, $6, $7) on conflict do nothing returning id`,
    [b.id, clean(d.name, 40) || 'Device', d.type, d.type === 'camera' ? d.place : null, d.simulated, hash(key), now])
  if (!rows.length) throw new Refused(`This building already has a ${d.simulated ? 'simulated' : 'real'} camera on the ${d.place}. Retire it first, or every item would count twice.`)
  return { id: rows[0].id, key }
}
export async function replaceKey(db: Db, viewer: Viewer, deviceId: string) {
  must(viewer, 'run')
  const key = newKey()
  if (!(await db.q('update devices set key_hash = $2 where id::text = $1 and retired_at is null returning id', [deviceId, hash(key)])).length) throw new Refused('That device has been retired.')
  return key
}
export async function retireDevice(db: Db, viewer: Viewer, deviceId: string, now = new Date()) {
  must(viewer, 'run')
  await db.q('update devices set retired_at = $2 where id::text = $1 and retired_at is null', [deviceId, now])
}

// ---- Setup, consent and leaving
export const listHaulers = (db: Db, viewer: Viewer) => { must(viewer, 'run'); return db.q<{ id: string; name: string; stop_weight_lb: number }>('select * from haulers order by name') }
const stopWeight = (v: unknown) => { const n = Number(v); if (!(n > 0 && n <= 2000)) throw new Refused('Write a weight above zero, in pounds.'); return n }
export async function saveHauler(db: Db, viewer: Viewer, h: { id?: string; name: string; stopLb: unknown }) {
  must(viewer, 'run')
  const lb = stopWeight(h.stopLb), name = clean(h.name, 60)
  if (h.id) { await db.q('update haulers set stop_weight_lb = $2 where id::text = $1', [h.id, lb]); return }
  if (!name) throw new Refused('Give the hauler a name.')
  if (!(await db.q('insert into haulers (name, stop_weight_lb) values ($1, $2) on conflict do nothing returning id', [name, lb])).length) throw new Refused('That hauler is already listed.')
}
// Each hauler sets its own line.
export async function setMyStopWeight(db: Db, viewer: Viewer, lb: unknown) {
  if (viewer.role !== 'hauler') throw new Refused('Your sign-in can’t do that.')
  await db.q('update haulers set stop_weight_lb = $2 where id = $1', [viewer.haulerId, stopWeight(lb)])
}
export async function addBuilding(db: Db, viewer: Viewer, b: { code: string; city: string; area: string; homes: unknown; haulerId?: string; madeUp: boolean; agreedOn: string; shareCity: boolean; shareNano: boolean; note?: string }, now = new Date()) {
  must(viewer, 'run')
  const city = Object.hasOwn(settings.cities, b.city) ? settings.cities[b.city] : null
  const code = b.code.trim(), homes = Number(b.homes), area = clean(b.area, 40)
  if (!/^[A-Za-z0-9-]{1,12}$/.test(code)) throw new Refused('Use a short code of letters and numbers, not an address.')
  if (!city) throw new Refused('Choose a city.')
  if (!area) throw new Refused('Give the area a name. The city only ever sees totals for an area.')
  if (!Number.isInteger(homes) || homes < 1 || homes > 5000) throw new Refused('Write how many homes the building has.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.agreedOn) || Number.isNaN(Date.parse(b.agreedOn))) throw new Refused('Write the day the building agreed to take part.')
  if (b.agreedOn > dayOf(now, city.timezone)) throw new Refused('The day the building agreed can’t be in the future.')
  await db.tx(async (t) => {
    const rows = await t.q<{ id: string }>(
      `insert into buildings (code, city, area, homes, timezone, made_up, hauler_id) values ($1, $2, $3, $4, $5, $6, $7) on conflict (code) do nothing returning id`,
      [code, b.city, area, homes, city.timezone, b.madeUp, b.haulerId || null])
    if (!rows.length) throw new Refused('That code is taken.')
    await t.q('insert into consents (building_id, granted_on, share_city, share_nano, note) values ($1, $2, $3, $4, $5)', [rows[0].id, b.agreedOn, b.shareCity, b.shareNano, clean(b.note, 200)])
    await t.q('insert into changes (building_id, by_whom, what) values ($1, $2, $3)', [rows[0].id, viewer.label, 'Added the building and its consent'])
  })
}
export type Consent = { id: string; granted_on: string; ended_on: string | null; share_city: boolean; share_nano: boolean; note: string }
export const consents = (db: Db, viewer: Viewer, b: Building) => {
  must(viewer, 'run', b)
  return db.q<Consent>(`select id, granted_on::text, ended_on::text, share_city, share_nano, note from consents where building_id = $1 order by granted_on desc`, [b.id])
}
export const changesFor = (db: Db, viewer: Viewer, b: Building) => { must(viewer, 'run', b); return db.q<{ at: Date; by_whom: string; what: string }>('select at, by_whom, what from changes where building_id = $1 order by id desc limit 20', [b.id]) }
export async function setSharing(db: Db, viewer: Viewer, b: Building, shareCity: boolean, shareNano: boolean) {
  must(viewer, 'run', b)
  await db.tx(async (t) => {
    await t.q('update consents set share_city = $2, share_nano = $3 where building_id = $1 and ended_on is null', [b.id, shareCity, shareNano])
    await t.q('insert into changes (building_id, by_whom, what) values ($1, $2, $3)', [b.id, viewer.label, `Sharing: city ${shareCity ? 'yes' : 'no'}, nano factory ${shareNano ? 'yes' : 'no'}`])
  })
}
export async function withdraw(db: Db, viewer: Viewer, b: Building, now = new Date()) {
  must(viewer, 'run', b)
  if (b.withdrawn_at) throw new Refused('This building has already left.')
  await db.tx(async (t) => {
    await t.q('update consents set ended_on = $2::timestamptz::date where building_id = $1 and ended_on is null', [b.id, now])
    await t.q('update buildings set withdrawn_at = $2, delete_after = $3 where id = $1', [b.id, now, new Date(+now + settings.rules.deleteWithinDays * 24 * HOUR)])
    await t.q('update devices set retired_at = $2 where building_id = $1 and retired_at is null', [b.id, now])
    await t.q('insert into changes (building_id, by_whom, what) values ($1, $2, $3)', [b.id, viewer.label, 'Ended the consent'])
  })
}
export async function deleteNow(db: Db, viewer: Viewer, b: Building, typed: string) {
  must(viewer, 'run', b)
  if (!b.withdrawn_at) throw new Refused('End the building’s consent first.')
  if (typed.trim() !== b.code) throw new Refused('Type the building’s code to confirm.')
  await eraseBuilding(db, b.id)
}
export async function eraseBuilding(db: Db, id: string) {
  await db.tx(async (t) => {
    // Sign-ins that only belonged to this building go with it.
    await t.q(`delete from people p where role = 'staff' and exists (select 1 from person_buildings where person_id = p.id and building_id = $1)
      and not exists (select 1 from person_buildings where person_id = p.id and building_id <> $1)`, [id])
    await t.q('delete from buildings where id = $1', [id])
    await t.q(`insert into changes (by_whom, what) values ('Platform', 'A building left and its records were deleted')`)
  })
}

// Deletes what is past its keeping time. Runs by itself, at most once an hour, when a device sends something or a screen is open.
export async function tidy(db: Db, now = new Date(), force = false) {
  const due = await db.q(`insert into jobs values ('tidy', $1) on conflict (name) do update set ran_at = excluded.ran_at where jobs.ran_at < $2 returning name`, [now, new Date(+now - (force ? -1 : HOUR))])
  if (!due.length) return
  const old = new Date(+now - settings.rules.keepLinesDays * 24 * HOUR)
  // Save any ended month that nobody has opened yet, before its lines go.
  for (const b of await db.q<Building>(`${BUILDING} where b.withdrawn_at is null`)) {
    const months = await db.q<{ hour: Date }>(`select distinct date_trunc('day', hour) as hour from records where building_id = $1 and hour < $2`, [b.id, now])
    for (const m of new Set(months.map((r) => monthOf(r.hour, b.timezone)))) if (m < monthOf(now, b.timezone)) await getReport(db, b, m, now)
  }
  await db.q(`delete from records where source <> 'pickup' and hour < $1`, [old])
  await db.q('delete from health where hour < $1', [old])
  await db.q('delete from sessions where expires_at < $1', [now])
  await db.q('delete from sign_in_tries where at < $1', [new Date(+now - 24 * HOUR)])
  for (const b of await db.q<{ id: string }>('select id from buildings where delete_after < $1', [now])) await eraseBuilding(db, b.id)
}
let looked = 0
export const tidySoon = async (db: Db) => {
  if (Date.now() - looked < 10 * 60_000) return
  looked = Date.now()
  await tidy(db).catch((e) => { looked = 0; console.error('Tidying failed', e) })
}
