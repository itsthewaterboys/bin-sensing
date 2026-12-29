// Takes a device's message. The device's key says which building and place it belongs to; the message never can.
import { createHash } from 'node:crypto'
import { settings } from '../settings'
import { recompare } from './checks'
import type { Db } from './db'
import { ALWAYS, materialSet } from './materials'
import { message, problems, type Problem } from './message'
import { BUILDING, getReport, revise, type Building } from './report'
import { dayOf, HOUR, monthOf } from './time'

export const hash = (key: string) => createHash('sha256').update(key).digest('hex')
export type Outcome =
  | { status: 200; body: { accepted: number; repeated: number; health: number } }
  | { status: 401 | 403 | 422; body: { error: string; lines?: Problem[] } }
const sends = { camera: 'camera', button: 'staff_tap', scale: 'pickup', package_log: 'package_tally' } as const
export type Device = { id: string; building_id: string; type: keyof typeof sends; place: 'bin' | 'chute' | null; simulated: boolean; retired_at: Date | null }

export async function ingest(db: Db, key: string | null, body: unknown, now = new Date()): Promise<Outcome> {
  const [device] = key ? await db.q<Device>('select * from devices where key_hash = $1', [hash(key)]) : []
  if (!device) return { status: 401, body: { error: 'This device key is not known.' } }
  if (device.retired_at) return { status: 403, body: { error: 'This device has been retired.' } }

  const parsed = message.safeParse(body)
  if (!parsed.success) return { status: 422, body: { error: 'The message was not accepted, and nothing from it was saved.', lines: problems(parsed.error) } }
  const { items, health, waiting } = parsed.data

  const kinds = new Set([...(await materialSet(db)).materials.map((m) => m.key), ...Object.keys(ALWAYS)])
  const bad: Problem[] = []
  const late = +now - settings.rules.lateDays * 24 * HOUR
  const checkHour = (where: string, hour: string) => {
    if (Date.parse(hour) > +now + 5 * 60_000) bad.push({ where, problem: 'is in the future. Check the device’s clock' })
    if (Date.parse(hour) < late) bad.push({ where, problem: `is more than ${settings.rules.lateDays} days old` })
  }
  items.forEach((it, i) => {
    if (it.source !== sends[device.type]) bad.push({ where: `items.${i}.source`, problem: 'is not something this device can send' })
    if (it.source === 'camera' && !kinds.has(it.kind)) bad.push({ where: `items.${i}.kind`, problem: 'is not on the material list' })
    checkHour(`items.${i}.hour`, it.hour)
  })
  health.forEach((h, i) => checkHour(`health.${i}.hour`, h.hour))
  if (bad.length) return { status: 422, body: { error: 'The message was not accepted, and nothing from it was saved.', lines: bad.slice(0, 20) } }

  return db.tx(async (t): Promise<Outcome> => {
    const [b] = await t.q<Building>(`${BUILDING} where b.id = $1 for update of b`, [device.building_id])
    const [consent] = await t.q<{ since: string }>('select granted_on::text as since from consents where building_id = $1 and ended_on is null', [b.id])
    if (b.withdrawn_at || !consent) return { status: 403, body: { error: 'This building has not agreed to take part, so nothing was saved.' } }
    const early = [['items', items], ['health', health]].flatMap(([list, all]) => (all as { hour: string }[]).flatMap((x, i) => dayOf(Date.parse(x.hour), b.timezone) < consent.since ? [{ where: `${list}.${i}.hour`, problem: 'is from before the building agreed to take part' }] : []))
    if (early.length) return { status: 422, body: { error: 'The message was not accepted, and nothing from it was saved.', lines: early.slice(0, 20) } }

    // Save an ended month as it stood before the late lines go in.
    const months = [...new Set([...items, ...health].map((x) => monthOf(Date.parse(x.hour), b.timezone)))].filter((m) => m < monthOf(now, b.timezone))
    for (const m of months) await getReport(t, b, m, now)

    const added = await t.q<{ hour: Date }>(
      `insert into records (building_id, device_id, line_id, source, place, kind, count, hour, confidence, size, model, weight_lb, simulated, received_at)
       select $1, $2, r.id, r.source, $3, r.kind, coalesce(r.count, 1), r.hour, r.confidence, r.size, r.model, r.weight_lb, $4, $5
       from jsonb_to_recordset($6::jsonb) as r(id text, source text, kind text, count int, hour timestamptz, confidence float8, size text, model text, weight_lb float8)
       on conflict do nothing returning hour`,
      [b.id, device.id, device.type === 'camera' ? device.place : null, device.simulated, now, JSON.stringify(items)])
    const hours = await t.q<{ hour: Date }>(
      `insert into health (device_id, hour, view)
       select distinct on (r.hour) $1::uuid, r.hour, r.view from jsonb_to_recordset($2::jsonb) as r(hour timestamptz, view text) order by r.hour, (r.view = 'clear')
       on conflict (device_id, hour) do update set view = excluded.view where health.view = 'clear' and excluded.view <> 'clear' returning hour`,
      [device.id, JSON.stringify(health)])
    await t.q('update devices set last_seen_at = greatest(last_seen_at, $2), waiting = $3 where id = $1', [device.id, now, waiting])

    const compared = added.length ? await recompare(t, b, added.map((r) => +r.hour)) : []
    for (const m of new Set([...months, ...compared])) {
      const inMonth = (r: { hour: Date }) => monthOf(r.hour, b.timezone) === m
      const lines = added.filter(inMonth).length, late = hours.filter(inMonth).length
      if (lines || late || compared.includes(m)) await revise(t, b, m, { lines, hours: late }, now)
    }
    return { status: 200, body: { accepted: added.length, repeated: items.length - added.length, health: hours.length } }
  })
}
