import Link from 'next/link'
import { settings } from '@/settings'
import { listBuildings, listDevices } from '@/server/buildings'
import { hidden } from '@/server/checks'
import { getDb } from '@/server/db'
import type { Building } from '@/server/report'
import type { ReactNode } from 'react'
import { getReport, type Report } from '@/server/report'
import { isMonth, monthOf } from '@/server/time'
import { main, missingShare, monthChoices, monthName, NAME, num, Page, partsOf, percent, plural, pounds, Key, RangeBar, Sim, Stack, Switch, usualMonth, Empty } from '../parts'
import { needViewer } from '../session'
import { Live, MonthPick } from '../ui'

export const metadata = { title: 'Buildings' }
const RANK = { worth: 0, close: 1, unknown: 2, not_yet: 3, none: 4 }
export default async function Buildings({ searchParams }: { searchParams: Promise<{ month?: string; place?: string }> }) {
  const viewer = await needViewer(), db = await getDb(), now = new Date(), tz = 'America/New_York'
  const current = monthOf(now, tz), { month: asked, place } = await searchParams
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
  const chutes = rows.filter((x) => x.r.chute.real || x.r.chute.simulated), look = (chutes.length && place === 'chute') || (chutes.length === rows.length && rows.length) ? 'chute' : 'bin'
  const views = chutes.length > 0 && chutes.length < rows.length && <Switch label="Which cameras" at={look} options={[['bin', 'Mailroom bins', `/buildings?month=${month}`], ['chute', 'Trash chutes', `/buildings?month=${month}&place=chute`]]} />
  if (look === 'chute') return <Chutes rows={chutes} month={month} current={current} views={views} />
  return (
    <Page title="Buildings" lead={open.length ? `${worth} of ${plural(open.length, 'building')} ${worth === 1 ? 'is' : 'are'} worth a stop for ${settings.words.many} ${month === current ? 'so far in' : 'in'} ${monthName(month)}.` : undefined}
      side={<><MonthPick months={monthChoices(current)} value={month} />{viewer.role === 'operator' && <Link className="button" href="/new">Add a building</Link>}</>}>
      <Live />{views}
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

// The chutes on their own: what fell, and which mailers staff never had a chance to set aside.
function Chutes({ rows, month, current, views }: { rows: { b: Building; r: Report; blind: boolean }[]; month: string; current: string; views: ReactNode }) {
  const seen = rows.filter((x) => !x.blind).map((x) => ({ ...x, c: (x.r.chute.real ?? x.r.chute.simulated)! })).sort((x, y) => y.c.lead - x.c.lead || x.b.code.localeCompare(y.b.code)), blind = rows.filter((x) => x.blind)
  // Real chutes are never added to simulated ones.
  const real = seen.filter((x) => !x.c.simulated), used = real.length ? real : seen, lost = used.reduce((n, x) => n + x.c.lead, 0), max = Math.max(1, ...seen.map((x) => x.c.seen))
  return (
    <Page title="Trash chutes" lead={used.length ? <>At least {plural(lost, settings.words.one, settings.words.many)} went down {plural(used.length, 'chute')} {month === current ? 'so far in' : 'in'} {monthName(month)}. Nobody can set those aside. <Sim on={!real.length} /></> : undefined} side={<MonthPick months={monthChoices(current)} value={month} keep="place=chute&" />}>
      <Live />{views}
      <ol className="list">{seen.map(({ b, r, c }) => { const s = main(r), same = s && s.simulated === c.simulated && s.lead + c.lead > 0, parts = partsOf(r, c)
        return <li key={b.id}><Link href={`/b/${b.code}?month=${month}&place=chute`} className="rowlink"><span className="name"><strong>Building {b.code}</strong><span className="muted small">{settings.cities[b.city]?.name}, {plural(b.homes, 'home')}</span></span>
          <span className="answer">At least {num(c.lead)}</span><span className="est"><Stack parts={parts} simulated={c.simulated} max={max} slim /><Key parts={parts} simulated={c.simulated} /></span>
          <span className="small muted gap">{same ? `At least ${percent(c.lead / (s.lead + c.lead))} of the ${settings.words.many} seen in this building` : 'No camera on a mailroom bin here'}</span></Link></li> })}
        {blind.map(({ b }) => <li key={b.id}><Link href={`/b/${b.code}`} className="rowlink"><span className="name"><strong>Building {b.code}</strong></span><span className="answer">Hidden</span><span className="est small">Hidden until the hand count is done</span></Link></li>)}</ol>
      <section className="narrow"><h2>What a chute can and can’t tell you</h2><p>A camera in the chute sees loose items and counts closed bags. It never guesses what is inside a bag, so every number is “at least”.</p><p>It can show how many {settings.words.many} skip the mailroom, and when the chute is busiest. It can’t add to a pickup, because nothing can be set aside from a chute.</p></section>
    </Page>
  )
}
