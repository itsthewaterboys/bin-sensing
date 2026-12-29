// Twelve made-up buildings with three months of simulated records. Every line goes through the same
// door a real device uses, so the sample data also exercises the platform.
import { settings } from '../settings'
import { DAY_SHAPE, item, pick, random, type Mix } from '../device/simulated'
import { addBuilding, addDevice, getBuilding, logPickup, saveHauler, tapFull } from './buildings'
import { enterCount, startCheck } from './checks'
import type { Db } from './db'
import { ingest } from './ingest'
import type { Viewer } from './rules'
import { floorHour, HOUR, localHour, monthBefore, monthOf, monthRange } from './time'

const DAY = 24 * HOUR
type Plan = { code: string; city: 'nyc' | 'atl'; area: string; homes: number; bin?: [plastic: number, paper: number, bags: number, unsure: number]; chute?: number; off?: [number, number]; quietDays?: number; lateDays?: number; noPickup?: number }
// Monthly counts carry over from the first demo's invented numbers.
export const PLAN: Plan[] = [
  { code: '01', city: 'nyc', area: 'Area A', homes: 84, bin: [79, 107, 72, 18] },
  { code: '02', city: 'nyc', area: 'Area A', homes: 146, bin: [147, 186, 127, 45], lateDays: 6, noPickup: 1 },
  { code: '03', city: 'nyc', area: 'Area A', homes: 120, chute: 210 },
  { code: '04', city: 'nyc', area: 'Area A', homes: 210, bin: [108, 154, 91, 22], chute: 380 },
  { code: '05', city: 'nyc', area: 'Area A', homes: 48, bin: [73, 94, 64, 12] },
  { code: '06', city: 'nyc', area: 'Area A', homes: 62, bin: [31, 42, 30, 6], off: [9, 15] },
  { code: '07', city: 'nyc', area: 'Area B', homes: 95, bin: [88, 120, 70, 16], chute: 190, noPickup: 1 },
  { code: '21', city: 'atl', area: 'Area C', homes: 260, bin: [274, 304, 220, 52], noPickup: 2 },
  { code: '22', city: 'atl', area: 'Area C', homes: 96, bin: [99, 129, 89, 18], chute: 200 },
  { code: '23', city: 'atl', area: 'Area C', homes: 180, bin: [116, 134, 97, 39], quietDays: 2 },
  { code: '24', city: 'atl', area: 'Area C', homes: 54, bin: [30, 41, 48, 8] },
  { code: '25', city: 'atl', area: 'Area C', homes: 130, chute: 230 },
]

async function person(db: Db, signIn: string, label: string, role: Viewer['role'], haulerId: string | null, buildingIds: string[] = []): Promise<Viewer> {
  const [p] = await db.q<{ id: string }>('insert into people (sign_in, label, role, hauler_id, demo) values ($1, $2, $3, $4, true) returning id', [signIn, label, role, haulerId])
  for (const b of buildingIds) await db.q('insert into person_buildings values ($1, $2)', [p.id, b])
  return { id: p.id, label, role, haulerId, buildingIds }
}

export async function seed(db: Db, now = new Date(), say: (s: string) => void = () => {}) {
  if ((await db.q('select 1 from people limit 1')).length) throw new Error('This database already has people in it. Sample data only goes into an empty one.')
  const boss = await person(db, 'demo-operator', `${settings.operator} operator`, 'operator', null)
  await saveHauler(db, boss, { name: 'Sample Hauler NYC', stopLb: settings.rules.stopWeightLb })
  await saveHauler(db, boss, { name: 'Sample Hauler ATL', stopLb: settings.rules.stopWeightLb })
  const haulers = Object.fromEntries((await db.q<{ id: string; name: string }>('select id, name from haulers')).map((h) => [h.name.slice(-3).toLowerCase(), h.id]))
  const crew = { nyc: await person(db, 'demo-hauler-nyc', 'Hauler, New York', 'hauler', haulers.nyc), atl: await person(db, 'demo-hauler-atl', 'Hauler, Atlanta', 'hauler', haulers.atl) }

  const tz = settings.cities.nyc.timezone
  const month = monthOf(now, tz)
  const [start] = monthRange(monthBefore(month, 2), tz)
  for (const [n, p] of PLAN.entries()) {
    say(`Building ${p.code}`)
    const r = random(1000 + n)
    await addBuilding(db, boss, { code: p.code, city: p.city, area: p.area, homes: p.homes, haulerId: haulers[p.city], madeUp: true, agreedOn: new Date(+start - 5 * DAY).toISOString().slice(0, 10), shareCity: true, shareNano: p.code !== '05', note: 'Made-up building' })
    const b = await getBuilding(db, boss, p.code)
    const one = await person(db, `demo-staff-${p.code}`, `Staff, Building ${p.code}`, 'staff', null, [b.id])
    const two = await person(db, `demo-porter-${p.code}`, `Porter, Building ${p.code}`, 'staff', null, [b.id])

    // Logged first, so a month that closes below already has them.
    // The hauler hasn't come to a few buildings lately, so the Stops screen has something to say.
    const visits = [2, 1, 0].flatMap((back) => [10, 24].map((day) => { const [from] = monthRange(monthBefore(month, back), tz); return +from + (day + 0.6) * DAY })).filter((at) => at + 2 * DAY <= +now)
    const skipped = new Set(p.noPickup ? visits.slice(-p.noPickup) : [])
    if (p.bin) for (let back = 2; back >= 0; back--) {
      const [from] = monthRange(monthBefore(month, back), tz)
      for (const day of [10, 24]) {
        const at = new Date(+from + (day + 0.6) * DAY)
        if (+at + 2 * DAY > +now) continue
        await tapFull(db, one, b, `s-tap-${p.code}-${back}-${day}`, new Date(+at - 5 * HOUR))
        // Weighed pickups are invented too: roughly what was put in, less what staff missed.
        const lb = ((p.bin[0] * 20 + p.bin[1] * 50) / 453.6 / 2) * (0.75 + r() * 0.4)
        if (!skipped.has(+at)) await logPickup(db, crew[p.city], b, `s-pickup-${p.code}-${back}-${day}`, lb.toFixed(1), localHour(floorHour(at), tz), new Date(+at + HOUR))
      }
    }

    for (const place of ['bin', 'chute'] as const) {
      const perMonth = place === 'bin' ? p.bin?.reduce((a, c) => a + c, 0) : p.chute
      if (!perMonth) continue
      const mix: Mix = place === 'bin' ? { plastic_mailer: p.bin![0], paper_mailer: p.bin![1], plastic_bag: p.bin![2], unsure: p.bin![3] } : { closed_bag: 72, paper_mailer: 8, plastic_mailer: 7, plastic_bag: 6, other: 4, unsure: 3 }
      const { key } = await addDevice(db, boss, b, { name: place === 'bin' ? 'Mailroom bin camera' : 'Chute camera', type: 'camera', place, simulated: true }, start)
      const perWeight = perMonth / 30.4 / DAY_SHAPE.reduce((a, c) => a + c, 0)
      const last = floorHour(+now - (place === 'bin' ? (p.quietDays ?? 0) * DAY : 0))
      const [thisMonth] = monthRange(month, tz)
      let items = [] as ReturnType<typeof item>[], health: { hour: string; view: 'clear' }[] = []
      const held = { items: [] as typeof items, health: [] as typeof health }
      const [lastMonthEnd] = monthRange(month, tz)
      const send = async (at: Date, i: typeof items, h: typeof health) => {
        for (let k = 0; k < Math.max(i.length, h.length); k += 500) {
          const out = await ingest(db, key, { message: 1, items: i.slice(k, k + 500), health: h.slice(k, k + 500) }, at)
          if (out.status !== 200) throw new Error(JSON.stringify(out.body))
        }
      }
      for (let h = +start; h < +last; h += HOUR) {
        const local = localHour(h, tz)
        const dayInMonth = (h - +thisMonth) / DAY
        const off = place === 'bin' && p.off && dayInMonth >= p.off[0] && dayInMonth < p.off[1]
        // This building's camera lost its connection for the end of last month and sent everything later.
        const late = place === 'bin' && p.lateDays && h >= +lastMonthEnd - p.lateDays * DAY && h < +lastMonthEnd
        const to = late ? held : { items, health }
        if (!off) {
          const hour = new Date(h).toISOString().replace(':00.000Z', ':00Z')
          to.health.push({ hour, view: 'clear' })
          let want = perWeight * DAY_SHAPE[+local.slice(11, 13)]
          for (; want > 0; want--) if (r() < want) to.items.push(item(pick(mix, r), r, hour, `s-${p.code}-${place}-${h / HOUR}-${to.items.length}`))
        }
        // Older days go in as big batches. A month always goes in before it ends, and the last days go hour by hour.
        const ends = monthOf(h + HOUR, tz) !== monthOf(h, tz)
        if (health.length >= 400 || ends || h > +last - 3 * DAY) { await send(new Date(h + HOUR - 1000), items, health); items = []; health = [] }
        if (held.health.length && h >= +lastMonthEnd + 2 * DAY) { await send(new Date(h + HOUR), held.items, held.health); held.items = []; held.health = [] }
      }
      if (held.health.length) await send(now, held.items, held.health)
    }

    // Hand counts for three buildings. In 04 the camera misses a lot, on purpose.
    const miss = { '04': 1.38, '21': 1.06, '01': 0.97 }[p.code]
    if (miss) for (const back of [1, 0]) {
      const [from] = monthRange(monthBefore(month, back), tz)
      const a = +from + 10 * DAY, z = +from + 17 * DAY, when = new Date(z + 3 * HOUR)
      if (+when > +now) continue
      const rows = await db.q<{ kind: string; n: number }>(`select kind, sum(count)::int as n from records where building_id = $1 and place = 'bin' and hour between $2 and $3 group by 1`, [b.id, new Date(a), new Date(z)])
      const seen = Object.fromEntries(rows.map((x) => [x.kind, x.n]))
      const hand = Object.fromEntries(settings.materials.filter((m) => !m.mixed).map((m) => [m.key, Math.round((seen[m.key] ?? 0) * miss)]))
      const lead = settings.materials.filter((m) => m.lead && !m.mixed).reduce((s, m) => s + hand[m.key], 0)
      await startCheck(db, one, b, localHour(a, tz), localHour(z, tz), Math.round((lead * 0.6) / 10) * 10, when)
      await enterCount(db, one, b, hand, when)
      await enterCount(db, two, b, { ...hand, plastic_bag: hand.plastic_bag + 1 }, when)
    }
  }
}
