import Link from 'next/link'
import type { ReactNode } from 'react'
import { settings } from '@/settings'
import type { Answer, Range } from '@/server/estimate'
import type { Report, Stream } from '@/server/report'
import { dayOf, HOUR, monthBefore } from '@/server/time'
import type { Day } from './ui'

export const num = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 })
const show = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 1 : 0, minimumFractionDigits: n < 10 && n > 0 ? 1 : 0 })
export const pounds = ([a, b]: Range) => (b === 0 ? '0 lb' : show(a) === show(b) ? `${show(b)}\u00a0lb` : `${show(a)} to ${show(b)}\u00a0lb`)
export const percent = (n: number) => (n > 0 && n < 0.01 ? 'under 1%' : `${Math.round(n * 100)}%`)
export const monthName = (m: string, year = true) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' })
export const when = (at: number | Date, tz: string) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', timeZone: tz })
export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`
export const ago = (at: Date | null, now = Date.now()) => {
  if (!at) return 'never'
  const h = (now - +at) / HOUR
  return h < 1 / 30 ? 'just now' : h < 1 ? plural(Math.round(h * 60), 'minute') + ' ago' : h < 48 ? plural(Math.round(h), 'hour') + ' ago' : plural(Math.round(h / 24), 'day') + ' ago'
}
export const Sim = ({ on = true }: { on?: boolean }) => (on ? <span className="tag">simulated</span> : null)
export const NAME: Record<Answer, string> = { worth: 'Worth a stop', close: 'Close', not_yet: 'Not yet', unknown: 'Can’t say', none: 'No bin camera' }

export const main = (r: Report): Stream | null => (r.basis ? r.bin[r.basis] : null)
export const missingShare = (s: Stream | null) => (s?.hours.total ? s.hours.missing / s.hours.total : 1)

// The first sentence of the report, and what to do about it.
export function verdict(r: Report): { why: string; next: string } {
  const s = main(r), many = settings.words.many, line = `${num(r.stopLb)} lb`
  const span = `${r.open ? 'So far in' : 'In'} ${monthName(r.month, false)}`
  const lb = s && pounds(s.lb), whose = r.hauler ? `${r.hauler}’s line of ${line}` : `the starting line of ${line}`
  switch (r.answer) {
    case 'worth': return { why: `${span}, the bin took in an estimated ${lb} of loose ${many}. Even the low end is above ${whose}.`, next: `Set loose ${many} aside in the mailroom and book a pickup.` }
    case 'close': return { why: `${span}, the bin took in an estimated ${lb} of loose ${many}. ${whose[0].toUpperCase() + whose.slice(1)} falls inside that range.`, next: 'Weigh the next pickup. A real weight says more than the estimate.' }
    case 'not_yet': return { why: `${span}, the bin took in an estimated ${lb} of loose ${many}, below ${whose}.`, next: r.open ? 'Leave it for now and look again at the end of the month.' : 'A pickup just for these is not worth it yet.' }
    case 'unknown': if (s && s.hours.gaps.reduce((n, g) => n + (g.why === 'before' ? g.to - g.from : 0), 0) / HOUR > s.hours.missing / 2) return { why: `The camera was only installed ${r.open ? 'this month' : 'during this month'}, so the estimate of ${lb} leaves most of it out.`, next: 'Leave it on. The first full month will say more.' }
      return { why: `The camera had no clear view for ${percent(missingShare(s))} of ${r.open ? 'the month so far' : 'the month'}, so the estimate of ${lb} is too low to rely on.`, next: 'Check that the camera is on, connected and not covered.' }
    default: return { why: 'This building has no camera on its mailroom bin.', next: `Staff can only set ${many} aside in the mailroom, so a chute alone can’t show whether a stop is worth it.` }
  }
}

export function RangeBar({ lb, max, line, simulated }: { lb: Range; max: number; line?: number; simulated: boolean }) {
  const at = (n: number) => `${Math.min(100, (n / max) * 100)}%`
  return (
    <div className="range" aria-hidden="true">
      <i className={simulated ? 'sim' : ''} style={{ left: at(lb[0]), width: `max(3px, ${Math.min(100, ((lb[1] - lb[0]) / max) * 100)}%)` }} />
      {line !== undefined && <u style={{ left: at(line) }} />}
    </div>
  )
}
export function daysOf(r: Report, s: Stream): Day[] {
  const missing: Record<string, number> = {}
  for (const g of s.hours.gaps) for (let h = g.from; h < g.to; h += HOUR) { const d = dayOf(h, r.timezone); missing[d] = (missing[d] ?? 0) + 1 }
  const out: Day[] = []
  for (let h = r.from + 12 * HOUR; h < r.to + 12 * HOUR; h += 24 * HOUR) {
    const day = dayOf(h, r.timezone)
    if (out.at(-1)?.day === day || !day.startsWith(r.month)) continue
    out.push({ day, label: new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }), n: s.days[day] ?? 0, missing: missing[day] ?? 0 })
  }
  return out
}
// The first week of a month says little, so screens open on the month before.
export const usualMonth = (now: string, today: Date, tz: string) => (Number(dayOf(today, tz).slice(8)) <= 7 ? monthBefore(now) : now)
export const monthChoices = (now: string) => [0, 1, 2, 3, 4, 5].map((n) => monthBefore(now, n)).map((month, i) => ({ month, label: monthName(month) + (i ? '' : ', so far') }))

export const Page = ({ title, eyebrow, lead, side, children }: { title: string; eyebrow?: ReactNode; lead?: ReactNode; side?: ReactNode; children: ReactNode }) => (
  <main id="main"><div className="head"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{lead && <p className="lead">{lead}</p>}</div>{side && <div className="side">{side}</div>}</div>{children}</main>
)
// A row of choices that each open their own address, so the back button and a shared link keep them.
export const Switch = ({ label, at, options }: { label: string; at: string; options: [key: string, name: string, href: string][] }) => (
  <nav className="switch noprint" aria-label={label}>{options.map(([key, name, href]) => <Link key={key} href={href} scroll={false} aria-current={key === at ? 'true' : undefined}>{name}</Link>)}</nav>
)
// Everything a camera logged, in the same few groups and tones on every screen.
export type Part = { key: string; name: string; n: number; tone: 'lead' | 'film' | 'closed' | 'other' | 'unsure' }
export function partsOf(r: Report, s: Stream): Part[] {
  const many = settings.words.many, rest = r.materials.filter((m) => !m.lead && s.counts[m.key]), film = rest.reduce((n, m) => n + s.counts[m.key], 0)
  const all: Part[] = [
    { key: 'lead', name: many[0].toUpperCase() + many.slice(1), n: s.lead, tone: 'lead' }, { key: 'film', name: rest.length === 1 ? rest[0].plural : 'Other materials', n: film, tone: 'film' },
    { key: 'closed', name: 'Closed bags', n: s.counts.closed_bag ?? 0, tone: 'closed' }, { key: 'other', name: 'Other items', n: s.counts.other ?? 0, tone: 'other' }, { key: 'unsure', name: 'Unsure', n: s.counts.unsure ?? 0, tone: 'unsure' },
  ]
  return all.filter((p) => p.n > 0)
}
export function Stack({ parts, simulated, max, slim }: { parts: Part[]; simulated: boolean; max?: number; slim?: boolean }) {
  const sum = parts.reduce((n, p) => n + p.n, 0), whole = max ?? sum
  return <div className={slim ? 'stack slim' : 'stack'} role="img" aria-label={sum ? parts.map((p) => `${p.name}: ${num(p.n)}`).join(', ') : 'Nothing logged'}>
    {parts.map((p) => <i key={p.key} className={`t-${p.tone}${simulated ? ' sim' : ''}`} style={{ width: `${(p.n / whole) * 100}%` }} title={`${p.name}: ${num(p.n)}`} />)}</div>
}
export const Key = ({ parts, simulated, atLeast }: { parts: Part[]; simulated: boolean; atLeast?: boolean }) => (
  <ul className="key">{parts.map((p) => <li key={p.key}><i className={`t-${p.tone}${simulated ? ' sim' : ''}`} /><span><strong>{atLeast && 'at least '}{num(p.n)}</strong> {p.name.toLowerCase()}</span></li>)}</ul>
)
export const Empty = ({ children, href, link }: { children: ReactNode; href?: string; link?: string }) => <p className="empty">{children} {href && <Link href={href}>{link}</Link>}</p>
