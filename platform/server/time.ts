// Months and hours in a building's own time zone.
export const HOUR = 3_600_000
const parts = (at: Date | number, tz: string) => Object.fromEntries(
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(at).map((p) => [p.type, p.value]))
export const monthOf = (at: Date | number, tz: string) => { const p = parts(at, tz); return `${p.year}-${p.month}` }
export const dayOf = (at: Date | number, tz: string) => { const p = parts(at, tz); return `${p.year}-${p.month}-${p.day}` }
export const localHour = (at: Date | number, tz: string) => { const p = parts(at, tz); return `${p.year}-${p.month}-${p.day}T${p.hour}:00` }

// The moment a wall-clock time happens in a time zone.
export function fromLocal(text: string, tz: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):00$/.exec(text)
  if (!m) return null
  const want = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4])
  if (new Date(want).toISOString().slice(0, 13) !== text.slice(0, 13)) return null
  let at = want
  for (let i = 0; i < 3; i++) {
    const shown = Date.parse(localHour(at, tz) + ':00Z')
    if (shown === want) break
    at += want - shown
  }
  return new Date(at)
}
export function monthRange(month: string, tz: string): [Date, Date] {
  const [y, m] = month.split('-').map(Number)
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
  return [fromLocal(`${month}-01T00:00`, tz)!, fromLocal(`${next}-01T00:00`, tz)!]
}
export const isMonth = (s: unknown): s is string => typeof s === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(s)
export const floorHour = (at: Date | number) => new Date(Math.floor(+at / HOUR) * HOUR)
export function monthBefore(month: string, back = 1) {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 7)
}
