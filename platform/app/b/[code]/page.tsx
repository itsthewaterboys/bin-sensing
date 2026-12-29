import Link from 'next/link'
import { redirect } from 'next/navigation'
import { settings } from '@/settings'
import { hidden } from '@/server/checks'
import { kindsIn } from '@/server/files'
import { getReport, type Report, type Stream } from '@/server/report'
import { may } from '@/server/rules'
import { isMonth, monthOf } from '@/server/time'
import { tapFull } from '../../actions'
import { Check } from '../../check'
import { daysOf, main, missingShare, monthChoices, monthName, NAME, num, Page, percent, plural, pounds, RangeBar, Sim, usualMonth, verdict, when } from '../../parts'
import { needBuilding } from '../../session'
import { Days, Form, Live, MonthPick, Print } from '../../ui'

export const generateMetadata = async ({ params }: { params: Promise<{ code: string }> }) => ({ title: `Building ${decodeURIComponent((await params).code)}` })
const { words, rules } = settings

export default async function ReportPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ month?: string }> }) {
  const { viewer, db, b } = await needBuilding((await params).code), now = new Date()
  if (b.withdrawn_at) redirect(`/b/${b.code}/setup`)
  const current = monthOf(now, b.timezone), asked = (await searchParams).month
  const month = isMonth(asked) && asked <= current ? asked : usualMonth(current, now, b.timezone)
  const full = may(viewer, 'tap full', b) && viewer.role === 'staff' && <section className="fullbox noprint"><Form action={tapFull} button="The bin is full" once><input type="hidden" name="code" value={b.code} /></Form></section>
  if (await hidden(db, viewer, b)) return <Page title={`Building ${b.code}`}><Live code={b.code} />{full}<div className="notice"><strong>A hand count is under way.</strong> The camera’s numbers stay hidden until two people have counted, so nobody is swayed. <Link href={`/b/${b.code}/count`}>Go to the hand count</Link></div></Page>
  const { report: r, revision, changes, savedAt } = await getReport(db, b, month, now)
  const s = main(r), say = verdict(r), city = settings.cities[b.city], other = r.basis === 'real' ? r.bin.simulated : null
  return (
    <Page title={`Building ${b.code}`} lead={<>Monthly report for {monthName(month)}{r.open ? ', so far' : ''}. {city?.name}, {plural(b.homes, 'home')}. {b.made_up && 'This building is made up.'}</>}
      side={<div className="row noprint"><MonthPick months={monthChoices(current)} value={month} /><Print /><a className="button" href={`/api/files/report?code=${encodeURIComponent(b.code)}&month=${month}`}>Spreadsheet file</a></div>}>
      <Live code={b.code} />{full}
      {revision > 1 && <div className="notice"><strong>This report changed after the month ended.</strong> On {when(savedAt!, b.timezone)}, {changed(changes)}. It is now version {revision}.</div>}
      <section className="verdict"><p className={`stamp ${r.answer}`}>{NAME[r.answer]}</p><div><p className="why">{say.why} <Sim on={!!s?.simulated} /></p><p className="next"><strong>Next:</strong> {say.next}</p></div></section>
      {s && <section aria-labelledby="bin"><h2 id="bin">Mailroom bin <Sim on={s.simulated} /></h2>
        <RangeBar lb={s.lb} max={Math.max(s.lb[1], r.stopLb * 1.5) * 1.02} line={r.stopLb} simulated={s.simulated} />
        <p className="small muted">{pounds(s.lb)} of loose {words.many}, estimated. The upright line is the stop weight, {num(r.stopLb)} lb.</p>
        <Items r={r} s={s} /><Days days={daysOf(r, s)} simulated={s.simulated} word={words.many} /><Trust r={r} s={s} /></section>}
      {other && <section><h2>Simulated bin <Sim /></h2><p>A simulated camera is also running here. Its {plural(other.lead, words.one)} are kept apart from the real count above.</p></section>}
      <section aria-labelledby="picked"><h2 id="picked">Pickups and full bins</h2>
        <dl className="facts"><div><dt>Weighed pickups</dt><dd>{r.pickups.length ? r.pickups.map((p, i) => <span key={i} className="block">{num(p.lb)} lb, {when(p.hour, r.timezone)} <Sim on={p.simulated} /></span>) : 'None this month'}</dd></div>
          <div><dt>Bin marked full</dt><dd>{r.taps.length ? <>{r.taps.map((t, i) => <span key={i} className="block">{when(t.hour, r.timezone)} <Sim on={t.simulated} /></span>)}</> : 'Not this month'}</dd></div>
          {(r.packages.real > 0 || r.packages.simulated > 0) && <div><dt>Packages delivered</dt><dd>{r.packages.real > 0 && <span className="block">{num(r.packages.real)}</span>}{r.packages.simulated > 0 && <span className="block">{num(r.packages.simulated)} <Sim /></span>}</dd></div>}</dl></section>
      <section aria-labelledby="hand"><h2 id="hand">Checked by hand</h2>{r.checks.length ? r.checks.map((c) => <Check key={c.id} c={c} r={r} />) : <p>Nobody has counted a bag by hand this month, so we don’t know how far off the camera is.</p>}</section>
      {[r.chute.real, r.chute.simulated].map((c) => c && <section key={String(c.simulated)}><h2>Trash chute <Sim on={c.simulated} /></h2><p>The camera counts what it can see falling. It never guesses what is inside a closed bag, so every number is “at least”, and none of it counts toward a stop.</p><Items r={r} s={c} chute /><Trust r={r} s={c} /></section>)}
      <section className="small muted end"><p>Weights are estimated from published figures for each kind of item, not measured here. The range covers how much single items differ. It doesn’t cover counting mistakes, which is what the hand count is for.</p>{city && <p>{city.note}</p>}<p>Material list {r.materialSet}{revision ? `, report version ${revision}` : ''}.</p></section>
    </Page>
  )
}
function changed(c: { lines?: number; hours?: number; other?: string[] }) {
  const parts = [c.lines ? `${plural(c.lines, 'late item')} arrived` : '', !c.lines && c.hours ? `${plural(c.hours, 'late hour')} of camera time arrived` : '', ...(c.other ?? [])].filter(Boolean)
  return parts.join(' and ') || 'something was corrected'
}
function Items({ r, s, chute }: { r: Report; s: Stream; chute?: boolean }) {
  return <table><thead><tr><th>Item</th><th className="num">{chute ? 'At least' : 'Count'}</th><th className="num">Estimated weight</th></tr></thead>
    <tbody>{kindsIn(r, s).map((k) => { const w = s.weights[k.key]; return <tr key={k.key} className={k.lead ? 'lead' : ''}><td>{k.name}</td><td className="num">{num(s.counts[k.key] ?? 0)}</td><td className="num">{w ? (chute ? `at least ${pounds([w[0], w[0]])}` : pounds(w)) : ''}</td></tr> })}</tbody></table>
}
function Trust({ r, s }: { r: Report; s: Stream }) {
  const { gaps, missing, total } = s.hours, long = [...gaps].sort((a, b) => b.to - b.from - (a.to - a.from)).slice(0, 4)
  const WHY = { silent: 'nothing arrived. It was off, or it hasn’t reconnected yet', view: 'the view was blocked or dark', before: 'the camera was not installed yet' }
  return <dl className="facts"><div><dt>Hours without a clear view</dt><dd>{num(missing)} of {num(total)} ({percent(missingShare(s))}){missingShare(s) > rules.largeGap && ', a large gap'}
    {long.map((g) => <span key={g.from} className="block small muted">{when(g.from, r.timezone)} to {when(g.to, r.timezone)}: {WHY[g.why]}</span>)}{gaps.length > 4 && <span className="block small muted">and {plural(gaps.length - 4, 'shorter gap')}</span>}
    {!missing && <span className="block small muted">It was on the whole time, so a day with nothing means nothing was thrown out.</span>}</dd></div>
    <div><dt>Items it was unsure about</dt><dd>{num(s.counts.unsure ?? 0)} of {num(s.seen)} ({percent(s.unsure)})</dd></div></dl>
}
