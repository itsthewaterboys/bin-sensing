import Link from 'next/link'
import { settings } from '@/settings'
import { listBuildings, listDevices } from '@/server/buildings'
import { hidden } from '@/server/checks'
import { getDb } from '@/server/db'
import { getReport } from '@/server/report'
import { isMonth, monthOf } from '@/server/time'
import { main, missingShare, monthChoices, monthName, NAME, num, Page, percent, plural, pounds, RangeBar, Sim, usualMonth, Empty } from '../parts'
import { needViewer } from '../session'
import { Live, MonthPick } from '../ui'

export const metadata = { title: 'Buildings' }
const RANK = { worth: 0, close: 1, unknown: 2, not_yet: 3, none: 4 }
export default async function Buildings({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const viewer = await needViewer(), db = await getDb(), now = new Date(), tz = 'America/New_York'
  const current = monthOf(now, tz), asked = (await searchParams).month
  const month = isMonth(asked) && asked <= current ? asked : usualMonth(current, now, tz)
  const all = await listBuildings(db, viewer), here = all.filter((b) => !b.withdrawn_at), left = all.filter((b) => b.withdrawn_at)
  const rows = []
  for (const b of here) rows.push({ b, blind: await hidden(db, viewer, b), r: (await getReport(db, b, month, now)).report })
  const quiet = viewer.role === 'operator' ? (await listDevices(db, viewer, undefined, now)).filter((d) => d.quiet) : []
  // Closest to being worth a stop first: the answer, then how much of the line the low end reaches.
  // A hidden building keeps its place by code, because its rank or color would give the camera's answer away.
  rows.sort((x, y) => Number(x.blind) - Number(y.blind) || (x.blind ? 0 : RANK[x.r.answer] - RANK[y.r.answer] || (main(y.r)?.lb[0] ?? 0) / y.r.stopLb - (main(x.r)?.lb[0] ?? 0) / x.r.stopLb))
  const max = Math.max(...rows.filter((x) => !x.blind).map(({ r }) => Math.max(main(r)?.lb[1] ?? 0, r.stopLb * 1.5))) * 1.02
  const open = rows.filter((x) => !x.blind), worth = open.filter((x) => x.r.answer === 'worth').length
  return (
    <Page title="Buildings" lead={open.length ? `${worth} of ${plural(open.length, 'building')} ${worth === 1 ? 'is' : 'are'} worth a stop for ${settings.words.many} ${month === current ? 'so far in' : 'in'} ${monthName(month)}.` : undefined}
      side={<><MonthPick months={monthChoices(current)} value={month} />{viewer.role === 'operator' && <Link className="button" href="/new">Add a building</Link>}</>}>
      <Live />
      {quiet.length > 0 && <div className="notice"><strong>{plural(quiet.length, 'camera')} {quiet.length === 1 ? 'has' : 'have'} been quiet for a day.</strong> {quiet.map((d) => `Building ${d.code}`).join(', ')}. <Link href="/devices">See devices</Link></div>}
      {!rows.length && <Empty href={viewer.role === 'operator' ? '/new' : undefined} link="Add the first one">No buildings here yet.</Empty>}
      <ol className="list">{rows.map(({ b, r, blind }) => {
        const s = main(r)
        return <li key={b.id}><Link href={`/b/${b.code}?month=${month}`} className="rowlink">
          <span className="name"><strong>Building {b.code}</strong><span className="muted small">{settings.cities[b.city]?.name}, {plural(b.homes, 'home')}</span></span>
          <span className={`answer ${blind ? 'none' : r.answer}`}>{blind ? 'Hidden' : NAME[r.answer]}</span>
          <span className="est">{blind ? <span className="small">Hidden until the hand count is done</span> : s ? <><RangeBar lb={s.lb} max={max} line={r.stopLb} simulated={s.simulated} /><span className="small">{pounds(s.lb)} estimated, stop weight {num(r.stopLb)} lb <Sim on={s.simulated} /></span></> : <span className="small muted">Chute only. It never counts toward a stop.</span>}</span>
          <span className="small muted gap">{!blind && s && missingShare(s) > settings.rules.largeGap ? `No clear view for ${percent(missingShare(s))} of the time` : ''}</span>
        </Link></li>
      })}</ol>
      {rows.length > 0 && <p className="small muted">Each bar runs from the low to the high estimate. The upright line is the hauler’s stop weight. Only {settings.words.many} in mailroom bins count.</p>}
      {left.length > 0 && <section><h2>Leaving</h2><ul className="plain">{left.map((b) => <li key={b.id}><Link href={`/b/${b.code}/setup`}>Building {b.code}</Link>, deleted by {b.delete_after!.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</li>)}</ul></section>}
    </Page>
  )
}
