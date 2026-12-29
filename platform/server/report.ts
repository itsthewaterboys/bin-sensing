// The monthly report. While a month is open it is worked out fresh each time. Once the month ends
// it is saved, and anything that arrives later makes a new revision that says it changed.
import { settings, type Material } from '../settings'
import type { Db } from './db'
import { addRanges, answer, gaps, weigh, type Answer, type CheckResult, type Counts, type Gap, type Range, type Tally } from './estimate'
import { materialSet } from './materials'
import { dayOf, floorHour, HOUR, localHour, monthOf, monthRange } from './time'

export type Building = {
  id: string; code: string; city: string; area: string; homes: number; timezone: string; made_up: boolean
  hauler_id: string | null; hauler: string | null; stop_weight_lb: number | null; created_at: Date; withdrawn_at: Date | null; delete_after: Date | null
}
export type Stream = {
  simulated: boolean; counts: Counts; weights: Record<string, Range>; lead: number; lb: Range
  seen: number; unsure: number; days: Record<string, number>
  busy?: number[] // items by hour of the day, from midnight. Reports saved before version 0.3 don't have it.
  hours: { total: number; missing: number; gaps: Gap[] }
}
export type Report = {
  code: string; city: string; homes: number; timezone: string; month: string; from: number; to: number; open: boolean
  hauler: string | null; stopLb: number; materialSet: number; materials: Material[]
  bin: { real: Stream | null; simulated: Stream | null }
  chute: { real: Stream | null; simulated: Stream | null }
  basis: 'real' | 'simulated' | null
  answer: Answer
  taps: { hour: number; simulated: boolean }[]
  pickups: { hour: number; lb: number; simulated: boolean }[]
  packages: { real: number; simulated: number }
  checks: ({ id: string; from: number; to: number } & CheckResult)[]
}
export type Changes = { lines?: number; hours?: number; other?: string[] }
export type Saved = { report: Report; revision: number; changes: Changes; savedAt: Date | null }

export const BUILDING = `select b.*, h.name as hauler, h.stop_weight_lb from buildings b left join haulers h on h.id = b.hauler_id`

export async function work(db: Db, b: Building, month: string, now: Date, keep?: Pick<Report, 'materialSet' | 'stopLb' | 'hauler'>): Promise<Report> {
  const [from, end] = monthRange(month, b.timezone)
  const open = +now < +end
  const to = open ? floorHour(now) : end
  const set = await materialSet(db, keep?.materialSet)
  const lead = set.materials.filter((m) => m.lead).map((m) => m.key)

  const rows = await db.q<Tally & { place: 'bin' | 'chute'; simulated: boolean; hour: Date }>(
    `select place, simulated, kind, size, hour, sum(count)::int as n from records
     where building_id = $1 and source = 'camera' and hour >= $2 and hour < $3 group by 1, 2, 3, 4, 5`, [b.id, from, end])
  const devices = await db.q<{ place: 'bin' | 'chute'; simulated: boolean; installed_at: Date }>(
    `select place, simulated, min(installed_at) as installed_at from devices where building_id = $1 and type = 'camera' and installed_at < $2
     and (retired_at is null or retired_at >= $3) group by 1, 2`, [b.id, end, from])
  const health = await db.q<{ place: string; simulated: boolean; hour: Date; clear: boolean }>(
    `select d.place, d.simulated, h.hour, bool_or(h.view = 'clear') as clear from health h join devices d on d.id = h.device_id
     where d.building_id = $1 and h.hour >= $2 and h.hour < $3 group by 1, 2, 3`, [b.id, from, end])

  const clocks = new Map<number, number>()
  const clock = (at: Date) => { let h = clocks.get(+at); if (h === undefined) clocks.set(+at, h = Number(localHour(at, b.timezone).slice(11, 13))); return h }
  const stream = (place: 'bin' | 'chute', simulated: boolean): Stream | null => {
    const mine = rows.filter((r) => r.place === place && r.simulated === simulated)
    const device = devices.find((d) => d.place === place && d.simulated === simulated)
    if (!device && !mine.length) return null
    const counts: Counts = {}, days: Record<string, number> = {}, busy: number[] = Array(24).fill(0)
    for (const r of mine) {
      busy[clock(r.hour)] += r.n
      counts[r.kind] = (counts[r.kind] ?? 0) + r.n
      if (lead.includes(r.kind)) { const d = dayOf(r.hour, b.timezone); days[d] = (days[d] ?? 0) + r.n }
    }
    const weights = weigh(mine, set.materials)
    const seen = Object.values(counts).reduce((s, n) => s + n, 0)
    const views = new Map(health.filter((h) => h.place === place && h.simulated === simulated).map((h) => [+h.hour, h.clear ? 'clear' : 'blocked']))
    return {
      simulated, counts, weights, days, seen, busy,
      lead: lead.reduce((s, k) => s + (counts[k] ?? 0), 0),
      lb: addRanges(lead.map((k) => weights[k] ?? [0, 0])),
      unsure: seen ? (counts.unsure ?? 0) / seen : 0,
      hours: gaps(+from, +to, views, device ? +device.installed_at : null),
    }
  }
  const both = (place: 'bin' | 'chute') => ({ real: stream(place, false), simulated: stream(place, true) })
  const bin = both('bin')
  const basis = bin.real ? 'real' as const : bin.simulated ? 'simulated' as const : null
  const main = basis && bin[basis]
  const stopLb = keep?.stopLb ?? b.stop_weight_lb ?? settings.rules.stopWeightLb

  const events = await db.q<{ source: string; hour: Date; count: number; weight_lb: number | null; simulated: boolean }>(
    `select source, hour, count, weight_lb, simulated from records where building_id = $1 and source <> 'camera' and undone_at is null
     and hour >= $2 and hour < $3 order by hour`, [b.id, from, end])
  const checks = await db.q<{ id: string; from_hour: Date; to_hour: Date; result: CheckResult }>(
    `select id, from_hour, to_hour, result from hand_checks where building_id = $1 and status = 'done' and to_hour >= $2 and to_hour < $3 order by to_hour, created_at`, [b.id, from, end])

  return {
    code: b.code, city: b.city, homes: b.homes, timezone: b.timezone, month, from: +from, to: +to, open,
    hauler: keep ? keep.hauler : b.hauler, stopLb, materialSet: set.id, materials: set.materials,
    bin, chute: both('chute'), basis,
    answer: answer(main && main.lb, stopLb, main && main.hours.total ? main.hours.missing / main.hours.total : 1, settings.rules.largeGap),
    taps: events.filter((e) => e.source === 'staff_tap').map((e) => ({ hour: +e.hour, simulated: e.simulated })),
    pickups: events.filter((e) => e.source === 'pickup').map((e) => ({ hour: +e.hour, lb: e.weight_lb!, simulated: e.simulated })),
    packages: {
      real: events.filter((e) => e.source === 'package_tally' && !e.simulated).reduce((s, e) => s + e.count, 0),
      simulated: events.filter((e) => e.source === 'package_tally' && e.simulated).reduce((s, e) => s + e.count, 0),
    },
    checks: checks.map((c) => ({ id: c.id, from: +c.from_hour, to: +c.to_hour, ...c.result })),
  }
}

async function latest(db: Db, b: Building, month: string): Promise<Saved | null> {
  const [row] = await db.q<{ data: Report; revision: number; changes: Changes; created_at: Date }>(
    'select data, revision, changes, created_at from reports where building_id = $1 and month = $2 order by revision desc limit 1', [b.id, month])
  return row ? { report: row.data, revision: row.revision, changes: row.changes, savedAt: row.created_at } : null
}
const lock = (db: Db, b: Building) => db.q('select id from buildings where id = $1 for update', [b.id])

export async function getReport(db: Db, b: Building, month: string, now = new Date()): Promise<Saved> {
  const open = month >= monthOf(now, b.timezone)
  if (open) return { report: await work(db, b, month, now), revision: 0, changes: {}, savedAt: null }
  return (await latest(db, b, month)) ?? db.tx(async (t) => {
    await lock(t, b)
    const other = await latest(t, b, month)
    if (other) return other
    const report = await work(t, b, month, now)
    await t.q('insert into reports (building_id, month, revision, data) values ($1, $2, 1, $3::jsonb)', [b.id, month, JSON.stringify(report)])
    return { report, revision: 1, changes: {}, savedAt: now }
  })
}

// Call inside a transaction, after something changed in a month that had already ended.
export async function revise(db: Db, b: Building, month: string, changes: Changes, now = new Date()) {
  if (month >= monthOf(now, b.timezone)) return
  await lock(db, b)
  const before = await latest(db, b, month)
  if (!before) return
  const report = await work(db, b, month, now, before.report)
  if (JSON.stringify(sorted(report)) === JSON.stringify(sorted(before.report))) return
  // A device that reconnects sends many small batches. Within an hour they count as one change.
  const same = before.revision > 1 && +now - +before.savedAt! < 3_600_000
  const all: Changes = same ? { lines: (before.changes.lines ?? 0) + (changes.lines ?? 0), hours: (before.changes.hours ?? 0) + (changes.hours ?? 0), other: [...new Set([...(before.changes.other ?? []), ...(changes.other ?? [])])] } : changes
  if (same) await db.q('update reports set data = $4::jsonb, changes = $5::jsonb where building_id = $1 and month = $2 and revision = $3', [b.id, month, before.revision, JSON.stringify(report), JSON.stringify(all)])
  else await db.q('insert into reports (building_id, month, revision, data, changes, created_at) values ($1, $2, $3, $4::jsonb, $5::jsonb, $6)', [b.id, month, before.revision + 1, JSON.stringify(report), JSON.stringify(all), now])
}
// The database hands back object keys in its own order.
const sorted = (v: any): any => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v

// What has built up in the mailroom bin since the hauler last came. Real and simulated stay apart here too.
export type Waiting = { simulated: boolean; from: Date; pickedUp: boolean; lead: number; lb: Range; closed: number; full: Date | null; missing: number; answer: Answer; stopLb: number }
export async function waiting(db: Db, b: Building, now = new Date()): Promise<Waiting | null> {
  const cameras = await db.q<{ simulated: boolean; installed_at: Date }>(`select simulated, min(installed_at) as installed_at from devices where building_id = $1 and type = 'camera' and place = 'bin' and retired_at is null group by 1 order by 1`, [b.id])
  if (!cameras.length) return null
  const { simulated, installed_at } = cameras[0]
  const [last] = await db.q<{ hour: Date; received_at: Date }>(`select hour, received_at from records where building_id = $1 and source = 'pickup' and simulated = $2 and undone_at is null and hour > $3 order by hour desc limit 1`, [b.id, simulated, new Date(+now - 60 * 24 * HOUR)])
  // Only the hour is kept. In the hour of the pickup, a line that arrived after the pickup was logged belongs to what comes next.
  const from = last ? new Date(+last.hour + HOUR) : new Date(Math.max(+floorHour(installed_at), +floorHour(now) - 30 * 24 * HOUR)), to = floorHour(now)
  const { materials } = await materialSet(db), lead = materials.filter((m) => m.lead).map((m) => m.key)
  const rows = await db.q<Tally>(`select kind, size, sum(count)::int as n from records where building_id = $1 and source = 'camera' and place = 'bin' and simulated = $2 and (hour >= $3 or (hour = $4 and received_at > $5)) group by 1, 2`, [b.id, simulated, from, last?.hour ?? null, last?.received_at ?? null])
  const [{ clear }] = await db.q<{ clear: number }>(`select count(distinct h.hour)::int as clear from health h join devices d on d.id = h.device_id where d.building_id = $1 and d.place = 'bin' and d.simulated = $2 and h.view = 'clear' and h.hour >= $3 and h.hour < $4`, [b.id, simulated, from, to])
  const [full] = await db.q<{ hour: Date }>(`select hour from records where building_id = $1 and source = 'staff_tap' and simulated = $2 and undone_at is null and hour >= $3 order by hour desc limit 1`, [b.id, simulated, from])
  const mine = rows.filter((r) => lead.includes(r.kind)), weights = weigh(mine, materials), lb = addRanges(Object.values(weights)), hours = Math.max(0, (+to - +from) / HOUR)
  const missing = hours ? Math.max(0, 1 - clear / hours) : 0, stopLb = b.stop_weight_lb ?? settings.rules.stopWeightLb
  return { simulated, from: last?.hour ?? from, pickedUp: !!last, lead: mine.reduce((s, r) => s + r.n, 0), lb, closed: rows.filter((r) => r.kind === 'closed_bag').reduce((s, r) => s + r.n, 0), full: full?.hour ?? null, missing, stopLb, answer: answer(lb, stopLb, missing, settings.rules.largeGap) }
}
