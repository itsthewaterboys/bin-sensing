// Files that leave the platform. Anything a spreadsheet could run as a formula is defused.
import { settings } from '../settings'
import { listBuildings } from './buildings'
import type { Db } from './db'
import { addRanges, type Range } from './estimate'
import { getReport, type Report, type Saved, type Stream } from './report'
import { must, Refused, type Viewer } from './rules'
import { monthOf } from './time'

const cell = (v: unknown) => {
  let s = v === null || v === undefined ? '' : typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v)
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}
export const csv = (rows: unknown[][]) => '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
const ANSWERS = { worth: 'worth a stop', close: 'close', not_yet: 'not yet', unknown: 'can’t say, too many hours missing', none: 'no bin camera' }

export function reportFile({ report: r, revision }: Saved) {
  const rows: unknown[][] = [['building', 'month', 'section', 'item', 'data', 'count', 'estimated_low_lb', 'estimated_high_lb', 'measured_lb', 'note']]
  const add = (section: string, item: string, sim: boolean, count: unknown, low: unknown = '', high: unknown = '', measured: unknown = '', note = '') =>
    rows.push([r.code, r.month, section, item, sim ? 'simulated' : 'real', count, low, high, measured, note])
  add('answer', ANSWERS[r.answer], r.basis !== 'real', '', '', '', '', `stop weight ${r.stopLb} lb${r.open ? ', month still open' : `, revision ${revision}`}`)
  for (const place of ['bin', 'chute'] as const) for (const s of [r[place].real, r[place].simulated]) if (s) {
    for (const k of kindsIn(r, s)) add(place, k.name, s.simulated, s.counts[k.key] ?? 0, s.weights[k.key]?.[0] ?? '', place === 'bin' ? s.weights[k.key]?.[1] ?? '' : '', '', place === 'chute' ? 'at least' : '')
    add(place, 'hours without a clear view', s.simulated, s.hours.missing, '', '', '', `of ${s.hours.total}`)
  }
  for (const p of r.pickups) add('pickup', localDay(p.hour, r.timezone), p.simulated, '', '', '', p.lb)
  add('full taps', 'taps', false, r.taps.filter((t) => !t.simulated).length)
  add('full taps', 'taps', true, r.taps.filter((t) => t.simulated).length)
  for (const c of r.checks) add('hand count', localDay(c.to, r.timezone), c.simulated, c.handLead, '', '', '', `camera counted ${c.cameraLead}, staff guessed ${c.guess}`)
  return csv(rows)
}
const localDay = (at: number, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(at)
// True when the camera logged lead items without saying which kind. A zero beside another lead kind would then be a guess.
export const cantTell = (r: Report, s: Stream) => r.materials.some((m) => m.mixed && s.counts[m.key])
const worthShowing = (r: Report, s: Stream) => r.materials.filter((m) => s.counts[m.key] || (!m.mixed && !(m.lead && cantTell(r, s))))
export const kindsIn = (r: Report, s: Stream) => [
  ...worthShowing(r, s).filter((m) => !m.retired || s.counts[m.key]).map((m) => ({ key: m.key, name: m.plural, lead: m.lead })),
  ...([['closed_bag', 'Closed bags'], ['other', 'Other items'], ['unsure', 'Unsure']] as const).filter(([k]) => k !== 'closed_bag' || s.counts[k]).map(([key, name]) => ({ key, name, lead: false })),
]

type Shared = { code: string; city: string; area: string; report: Report }
async function sharedWith(db: Db, viewer: Viewer, who: 'share_city' | 'share_nano', month: string, now: Date): Promise<Shared[]> {
  must(viewer, 'run')
  // Finished months only. Comparing two files from an open month could show what one building added.
  if (Object.values(settings.cities).some((c) => month >= monthOf(now, c.timezone))) throw new Refused('Files are made once a month has ended.')
  const ok = new Set((await db.q<{ building_id: string }>(`select building_id from consents where ended_on is null and ${who}`)).map((r) => r.building_id))
  const out: Shared[] = []
  for (const b of await listBuildings(db, viewer)) if (ok.has(b.id) && !b.withdrawn_at) out.push({ code: b.code, city: b.city, area: b.area, report: (await getReport(db, b, month, now)).report })
  return out
}

export type AreaRow = { city: string; area: string; simulated: boolean; buildings: number; held: string | null; kinds: { name: string; n: number; lb: Range; held: boolean }[] }
// An area total can give a building away, so a small or lopsided area is held back.
export async function cityAreas(db: Db, viewer: Viewer, month: string, now = new Date()): Promise<AreaRow[]> {
  const { cityMinBuildings: least, cityMaxShare: most } = settings.rules
  const groups = new Map<string, { row: AreaRow; from: { r: Report; s: Stream }[] }>()
  for (const b of await sharedWith(db, viewer, 'share_city', month, now)) for (const s of [b.report.bin.real, b.report.bin.simulated]) {
    if (!s) continue
    const key = JSON.stringify([b.city, b.area, s.simulated])
    const g = groups.get(key) ?? { row: { city: settings.cities[b.city]?.name ?? b.city, area: b.area, simulated: s.simulated, buildings: 0, held: null, kinds: [] }, from: [] }
    groups.set(key, g)
    g.from.push({ r: b.report, s })
  }
  return [...groups.values()].map(({ row, from }) => {
    const giving = from.filter(({ s }) => s.lead > 0)
    const sum = giving.reduce((t, { s }) => t + s.lead, 0)
    row.buildings = giving.length
    if (giving.length < least) return { ...row, held: `Fewer than ${least} buildings` }
    if (Math.max(...giving.map(({ s }) => s.lead)) > sum * most) return { ...row, held: 'One building makes up more than half' }
    const kinds = new Map(from.flatMap(({ r }) => r.materials.filter((m) => !m.mixed || from.some(({ s }) => s.counts[m.key])).map((m) => [m.key, m.plural] as const)))
    row.kinds = [...kinds].map(([key, name]) => {
      const each = from.map(({ s }) => s.counts[key] ?? 0), n = each.reduce((a, b) => a + b, 0)
      const held = n > 0 && (each.filter(Boolean).length < least || Math.max(...each) > n * most)
      return { name, n: held ? 0 : n, lb: held ? [0, 0] as Range : addRanges(from.map(({ s }) => s.weights[key] ?? [0, 0])), held }
    })
    return row
  }).sort((a, b) => a.city.localeCompare(b.city) || a.area.localeCompare(b.area))
}
export async function cityFile(db: Db, viewer: Viewer, month: string, now = new Date()) {
  const rows: unknown[][] = [['city', 'area', 'month', 'data', 'item', 'count', 'estimated_low_lb', 'estimated_high_lb', 'note']]
  for (const a of await cityAreas(db, viewer, month, now)) {
    const head = [a.city, a.area, month, a.simulated ? 'simulated' : 'real']
    if (a.held) rows.push([...head, 'all', '', '', '', `held back: ${a.held.toLowerCase()}`])
    else for (const k of a.kinds) rows.push(k.held ? [...head, k.name, '', '', '', 'held back: too few buildings'] : [...head, k.name, k.n, k.lb[0], k.lb[1], 'mailroom bins only'])
  }
  return csv(rows)
}
// One line for each building a hauler serves. A hauler gets its own buildings, and the operator gets all of them.
export async function haulerFile(db: Db, viewer: Viewer, month: string, now = new Date()) {
  if (viewer.role === 'staff') throw new Refused('Your sign-in can’t do that.')
  const rows: unknown[][] = [['building', 'hauler', 'month', 'data', 'mailers', 'estimated_low_lb', 'estimated_high_lb', 'stop_weight_lb', 'answer', 'picked_up_lb', 'hours_missing_percent', 'note'].map((h) => (h === 'mailers' ? settings.words.many : h))]
  for (const b of await listBuildings(db, viewer)) {
    if (b.withdrawn_at || !b.hauler_id) continue
    const { report: r } = await getReport(db, b, month, now), s = r.basis && r.bin[r.basis]
    if (s) rows.push([b.code, r.hauler, month, s.simulated ? 'simulated' : 'real', s.lead, s.lb[0], s.lb[1], r.stopLb, ANSWERS[r.answer], r.pickups.filter((p) => p.simulated === s.simulated).reduce((t, p) => t + p.lb, 0), s.hours.total ? Math.round((s.hours.missing / s.hours.total) * 100) : '', `mailroom bin only${r.open ? ', month still open' : ''}`])
  }
  return csv(rows)
}
export async function nanoFile(db: Db, viewer: Viewer, month: string, now = new Date()) {
  const rows: unknown[][] = [['building', 'city', 'month', 'data', 'item', 'count', 'estimated_low_lb', 'estimated_high_lb', 'picked_up_lb', 'note']]
  for (const { code, city, report: r } of await sharedWith(db, viewer, 'share_nano', month, now)) {
    for (const s of [r.bin.real, r.bin.simulated]) if (s) for (const m of worthShowing(r, s)) if (m.lead) {
      rows.push([code, settings.cities[city]?.name ?? city, month, s.simulated ? 'simulated' : 'real', m.plural, s.counts[m.key] ?? 0, s.weights[m.key]?.[0] ?? 0, s.weights[m.key]?.[1] ?? 0, '', 'mailroom bin'])
    }
    for (const sim of [false, true]) { const p = r.pickups.filter((x) => x.simulated === sim); if (p.length) rows.push([code, settings.cities[city]?.name ?? city, month, sim ? 'simulated' : 'real', 'All pickups', p.length, '', '', p.reduce((t, x) => t + x.lb, 0), 'weighed']) }
  }
  return csv(rows)
}
