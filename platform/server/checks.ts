// Hand counts. Staff write down a guess, two people count the same bag without seeing each other's
// number, and only then does the camera's count appear.
import { settings } from '../settings'
import type { Db } from './db'
import { apart, compare, type CheckResult, type Counts } from './estimate'
import { materialSet } from './materials'
import type { Building } from './report'
import { revise } from './report'
import { Refused, must, type Viewer } from './rules'
import { fromLocal, HOUR, monthOf } from './time'

export type Check = { id: string; building_id: string; from_hour: Date; to_hour: Date; guess: number; status: 'open' | 'done' | 'cancelled'; round: number; created_at: Date; finished_at: Date | null; result: CheckResult | null }
export type CheckView = Omit<Check, 'guess' | 'result'> & { counted: number; mine: Counts | null; recount: boolean }

const isWhole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 2000

// A count left open too long is dropped, because the camera's lines for that bag would be deleted before it ends.
const cutoff = (now: Date) => new Date(+now - settings.rules.checkDays * 24 * HOUR)
export const openCheck = async (db: Db, b: Building, now = new Date()) =>
  (await db.q<Check>(`select * from hand_checks where building_id = $1 and status = 'open' and created_at > $2`, [b.id, cutoff(now)]))[0] ?? null

// What one person may know: how many people have counted, and only their own numbers.
export async function viewCheck(db: Db, viewer: Viewer, b: Building, now = new Date()): Promise<CheckView | null> {
  must(viewer, 'see lines', b)
  const check = await openCheck(db, b, now)
  if (!check) return null
  const counts = await db.q<{ person_id: string; counts: Counts }>('select person_id, counts from hand_counts where check_id = $1 and round = $2', [check.id, check.round])
  const { guess: _g, result: _r, ...rest } = check // the guess stays hidden too, so it can't sway anyone
  return { ...rest, counted: counts.length, mine: counts.find((c) => c.person_id === viewer.id)?.counts ?? null, recount: check.round > 1 }
}
// Staff can't see the camera's figures while a check is open. Otherwise the count wouldn't be blind.
export const hidden = async (db: Db, viewer: Viewer, b: Building) => viewer.role === 'staff' && !!(await openCheck(db, b))

export async function startCheck(db: Db, viewer: Viewer, b: Building, from: string, to: string, guess: unknown, now = new Date()) {
  must(viewer, 'hand count', b)
  const [a, z] = [fromLocal(from, b.timezone), fromLocal(to, b.timezone)]
  if (!a || !z) throw new Refused('Choose when the bag went in and when it came out.')
  if (a > z) throw new Refused('The bag has to go in before it comes out.')
  if (+z > +now) throw new Refused('The bag can’t come out in the future.')
  if (+z - +a > 31 * 24 * HOUR) throw new Refused('Choose one bag, no more than a month old.')
  if (+a < +now - settings.rules.lateDays * 24 * HOUR) throw new Refused(`Choose a bag from the last ${settings.rules.lateDays} days.`)
  if (!isWhole(guess)) throw new Refused('Write your guess as a whole number.')
  await db.q(`update hand_checks set status = 'cancelled' where building_id = $1 and status = 'open' and created_at <= $2`, [b.id, cutoff(now)])
  const rows = await db.q(`insert into hand_checks (building_id, from_hour, to_hour, guess, created_at) values ($1, $2, $3, $4, $5) on conflict do nothing returning id`, [b.id, a, z, guess, now])
  if (!rows.length) throw new Refused('A hand count is already under way.')
}

export async function enterCount(db: Db, viewer: Viewer, b: Building, entered: Record<string, unknown>, now = new Date()): Promise<'waiting' | 'recount' | 'done'> {
  must(viewer, 'hand count', b)
  const { materials } = await materialSet(db)
  const kinds = materials.filter((m) => !m.retired && !m.mixed).map((m) => m.key)
  if (Object.keys(entered).length !== kinds.length || !kinds.every((k) => isWhole(entered[k]))) throw new Refused('Fill in every kind with a whole number. Use 0 for none.')
  return db.tx(async (t) => {
    const [check] = await t.q<Check>(`select * from hand_checks where building_id = $1 and status = 'open' and created_at > $2 for update`, [b.id, cutoff(now)])
    if (!check) throw new Refused('There is no hand count under way.')
    const before = await t.q<{ person_id: string }>('select person_id from hand_counts where check_id = $1 and round = $2', [check.id, check.round])
    if (before.some((c) => c.person_id === viewer.id)) throw new Refused('Your count is in. A second person has to count the same bag.')
    await t.q('insert into hand_counts (check_id, round, person_id, counts) values ($1, $2, $3, $4::jsonb)', [check.id, check.round, viewer.id, JSON.stringify(entered)])
    if (before.length === 0) return 'waiting'
    const [one, two] = await t.q<{ counts: Counts }>('select counts from hand_counts where check_id = $1 and round = $2', [check.id, check.round])
    // If the material list changed between the two, they counted different things.
    if (Object.keys(one.counts).sort().join() !== Object.keys(two.counts).sort().join() || apart(one.counts, two.counts, kinds) > settings.rules.recountAbove) {
      await t.q('update hand_checks set round = round + 1 where id = $1', [check.id])
      return 'recount'
    }
    await t.q(`update hand_checks set status = 'done', finished_at = $2, result = $3::jsonb where id = $1`, [check.id, now, JSON.stringify(await result(t, b, check, [one.counts, two.counts]))])
    await revise(t, b, monthOf(check.to_hour, b.timezone), { other: ['a hand count was added'] }, now)
    return 'done'
  })
}
export async function cancelCheck(db: Db, viewer: Viewer, b: Building) {
  must(viewer, 'hand count', b)
  await db.q(`update hand_checks set status = 'cancelled' where building_id = $1 and status = 'open'`, [b.id])
}

// Bags change in the middle of an hour, and only the hour is kept. So in the hour a bag came out, only lines that had
// already arrived when the count began belong to it, and the next bag gets the rest.
async function result(db: Db, b: Building, check: Check, hands: Counts[]) {
  const [before] = await db.q<{ created_at: Date }>(`select created_at from hand_checks where building_id = $1 and status = 'done' and to_hour = $2 and created_at < $3 order by created_at desc limit 1`, [b.id, check.from_hour, check.created_at])
  const [{ real }] = await db.q<{ real: boolean }>(`select exists (select 1 from devices where building_id = $1 and place = 'bin' and not simulated and installed_at < $3::timestamptz + interval '1 hour' and (retired_at is null or retired_at >= $2)) as real`, [b.id, check.from_hour, check.to_hour])
  const rows = await db.q<{ kind: string; n: number }>(
    `select kind, sum(count)::int as n from records where building_id = $1 and source = 'camera' and place = 'bin' and simulated = $4 and hour between $2 and $3
     and (hour < $3 or received_at <= $5) and ($6::timestamptz is null or hour > $2 or received_at > $6) group by 1`,
    [b.id, check.from_hour, check.to_hour, !real, check.created_at, before?.created_at ?? null])
  const { materials } = await materialSet(db)
  const live = materials.filter((m) => m.key in hands[0]) // what the two people were asked to count, even if the list has changed since
  return compare(hands, Object.fromEntries(rows.map((r) => [r.kind, r.n])), check.guess, live.filter((m) => m.lead).map((m) => m.key), live.filter((m) => !m.lead).map((m) => m.key), settings.rules, !real, materials.filter((m) => m.mixed).map((m) => m.key))
}
// Late lines can belong to a bag that was already counted by hand.
export async function recompare(db: Db, b: Building, hours: number[]): Promise<string[]> {
  const months = new Set<string>()
  const checks = await db.q<Check>(`select * from hand_checks where building_id = $1 and status = 'done' and to_hour >= $2 and from_hour <= $3`, [b.id, new Date(Math.min(...hours)), new Date(Math.max(...hours))])
  for (const c of checks) {
    if (!hours.some((h) => h >= +c.from_hour && h <= +c.to_hour)) continue
    const hands = await db.q<{ counts: Counts }>('select counts from hand_counts where check_id = $1 and round = $2', [c.id, c.round])
    await db.q('update hand_checks set result = $2::jsonb where id = $1', [c.id, JSON.stringify(await result(db, b, c, hands.map((h) => h.counts)))])
    months.add(monthOf(c.to_hour, b.timezone))
  }
  return [...months]
}
