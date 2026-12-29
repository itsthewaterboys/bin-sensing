import Link from 'next/link'
import { redirect } from 'next/navigation'
import { settings } from '@/settings'
import { hidden } from '@/server/checks'
import { cantTell, kindsIn } from '@/server/files'
import { getReport, type Report, type Stream } from '@/server/report'
import { may } from '@/server/rules'
import { isMonth, monthOf } from '@/server/time'
import { tapFull } from '../../actions'
import { Check } from '../../check'
import { daysOf, Key, main, missingShare, monthChoices, monthName, NAME, num, Page, partsOf, percent, plural, pounds, RangeBar, Sim, Stack, Switch, usualMonth, verdict, when } from '../../parts'
import { needBuilding } from '../../session'
import { Days, Form, Hours, Live, MonthPick, Print, Share } from '../../ui'

export const generateMetadata = async ({ params }: { params: Promise<{ code: string }> }) => ({ title: `Building ${decodeURIComponent((await params).code)}` })
const { words, rules } = settings
type View = 'both' | 'bin' | 'chute'

export default async function ReportPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ month?: string; place?: string }> }) {
  const { viewer, db, b } = await needBuilding((await params).code), now = new Date()
  if (b.withdrawn_at) redirect(`/b/${b.code}/setup`)
  const current = monthOf(now, b.timezone), { month: asked, place } = await searchParams
  const month = isMonth(asked) && asked <= current ? asked : usualMonth(current, now, b.timezone)
  const full = may(viewer, 'tap full', b) && viewer.role === 'staff' && <section className="fullbox noprint"><Form action={tapFull} button="The bin is full" once><input type="hidden" name="code" value={b.code} /></Form></section>
  if (await hidden(db, viewer, b)) return <Page title={`Building ${b.code}`}><Live code={b.code} />{full}<div className="notice"><strong>A hand count is under way.</strong> The camera’s numbers stay hidden until two people have counted, so nobody is swayed. <Link href={`/b/${b.code}/count`}>Go to the hand count</Link></div></Page>
  const { report: r, revision, changes, savedAt } = await getReport(db, b, month, now)
  const s = main(r), c = r.chute.real ?? r.chute.simulated, city = settings.cities[b.city]
  const view: View = s && c ? (place === 'bin' || place === 'chute' ? place : 'both') : c ? 'chute' : 'bin'
  const span = `${r.open ? 'so far in' : 'in'} ${monthName(month, false)}`, here = `/b/${b.code}?month=${month}`
  // Real and simulated counts are never added up, even in a headline.
  const together = view === 'both' && s!.simulated === c!.simulated
  const title = !s && !c ? `Nothing watched ${span}` : view === 'chute' ? `At least ${plural(c!.lead, words.one, words.many)} went down the chute ${span}`
    : together ? `At least ${plural(s!.lead + c!.lead, words.one, words.many)} seen in this building ${span}` : `${plural(s!.lead, words.one, words.many)} seen in the mailroom bin ${span}`
  const others = [r.basis === 'real' ? r.bin.simulated : null, r.chute.real && r.chute.simulated].filter((x): x is Stream => !!x)
  return (
    <Page title={title} eyebrow={<>Building {b.code} / {city?.name} / {plural(b.homes, 'home')}{b.made_up && ' / made up'}</>}
      side={<MonthPick months={monthChoices(current)} value={month} keep={view === 'both' || !s || !c ? '' : `place=${view}&`} />}>
      <Live code={b.code} />{full}
      {revision > 1 && <div className="notice"><strong>This report changed after the month ended.</strong> On {when(savedAt!, b.timezone)}, {changed(changes)}. It is now version {revision}.</div>}
      {s && c && <Switch label="Which camera" at={view} options={[['both', 'Both', here], ['bin', 'Mailroom bin', `${here}&place=bin`], ['chute', 'Trash chute', `${here}&place=chute`]]} />}
      <div className="split">
        <Receipt r={r} revision={revision} />
        <div className="stackup">
          {view !== 'chute' && s && <section aria-labelledby="bin"><h2 id="bin">Mailroom bin <Sim on={s.simulated} /></h2><Level r={r} s={s} />
            <h3>The {words.many}, by estimated weight</h3><Weights r={r} s={s} />
            <h3>Day by day</h3><Days days={daysOf(r, s)} simulated={s.simulated} word={words.many} />{view === 'bin' && s.busy && <><h3>Hour by hour</h3><Hours busy={s.busy} simulated={s.simulated} /></>}<Trust r={r} s={s} /></section>}
          {view !== 'bin' && c && <Chute r={r} c={c} s={s} brief={view === 'both'} more={`${here}&place=chute`} />}
          {others.map((o) => <section key={o === r.bin.simulated ? 'bin' : 'chute'}><h2>Simulated {o === r.bin.simulated ? 'bin' : 'chute'} <Sim /></h2><p>A simulated camera is also running here. Its {plural(o.lead, words.one, words.many)} are kept apart from the real count above.</p></section>)}
        </div>
      </div>
      <section aria-labelledby="picked"><h2 id="picked">Pickups and full bins</h2>
        <dl className="facts"><div><dt>Weighed pickups</dt><dd>{r.pickups.length ? r.pickups.map((p, i) => <span key={i} className="block">{num(p.lb)} lb, {when(p.hour, r.timezone)} <Sim on={p.simulated} /></span>) : 'None this month'}</dd></div>
          <div><dt>Bin marked full</dt><dd>{r.taps.length ? r.taps.map((t, i) => <span key={i} className="block">{when(t.hour, r.timezone)} <Sim on={t.simulated} /></span>) : 'Not this month'}</dd></div>
          {(r.packages.real > 0 || r.packages.simulated > 0) && <div><dt>Packages delivered</dt><dd>{r.packages.real > 0 && <span className="block">{num(r.packages.real)}</span>}{r.packages.simulated > 0 && <span className="block">{num(r.packages.simulated)} <Sim /></span>}</dd></div>}</dl></section>
      <section aria-labelledby="hand"><h2 id="hand">Checked by hand</h2>{r.checks.length ? r.checks.map((x) => <Check key={x.id} c={x} r={r} />) : <p>Nobody has counted a bag by hand this month, so we don’t know how far off the camera is.</p>}</section>
      <section className="small muted end"><p>Weights are estimated from published figures for each kind of item, not measured here. The range covers how much single items differ. It doesn’t cover counting mistakes, which is what the hand count is for.</p>{city && <p>{city.note}</p>}<p>Material list {r.materialSet}{revision ? `, report version ${revision}` : ''}.</p></section>
    </Page>
  )
}

// The one thing to read, and the one thing to pass on. It is about the mailroom bin only.
function Receipt({ r, revision }: { r: Report; revision: number }) {
  const s = main(r), say = verdict(r), last = r.checks.filter((x) => x.simulated === !!s?.simulated).at(-1), picked = r.pickups.filter((p) => p.simulated === !!s?.simulated), lb = picked.reduce((n, p) => n + p.lb, 0)
  const hand = last ? (last.off === null ? 'No items in the bag' : last.off === 0 ? 'Camera matched' : `Camera ${percent(last.off)} ${last.cameraLead < last.handLead ? 'under' : 'over'}`) : 'Not this month'
  const text = [`Building ${r.code}, ${monthName(r.month)}${r.open ? ' so far' : ''}${s?.simulated ? ' (simulated)' : ''}`, NAME[r.answer], say.why, ...(s ? [`Picked up: ${picked.length ? `${num(lb)} lb in ${plural(picked.length, 'pickup')}` : 'nothing yet'}.`, `No clear view: ${percent(missingShare(s))} of the time. Checked by hand: ${hand.toLowerCase()}.`] : []), `Next: ${say.next}`].join('\n')
  return (
    <aside className="panel receipt" aria-labelledby="receipt"><h2 id="receipt">Monthly receipt <Sim on={!!s?.simulated} /></h2>
      <p className={`stamp ${r.answer}`}>{NAME[r.answer]}</p>
      <p className="why">{say.why}</p>
      {s && <><RangeBar lb={s.lb} max={Math.max(s.lb[1], r.stopLb * 1.5) * 1.02} line={r.stopLb} simulated={s.simulated} />
        <dl className="slip"><div><dt>Estimated weight</dt><dd>{pounds(s.lb)}</dd></div><div><dt>Stop weight, the upright line</dt><dd>{num(r.stopLb)} lb</dd></div><div><dt>Picked up</dt><dd>{picked.length ? `${num(lb)} lb in ${picked.length}` : 'Nothing yet'}</dd></div><div><dt>No clear view</dt><dd>{percent(missingShare(s))}</dd></div><div><dt>Checked by hand</dt><dd>{hand}</dd></div></dl></>}
      <p><strong>Next:</strong> {say.next}</p>
      <Share title={`Building ${r.code}, ${monthName(r.month)}`} text={text} />
      <div className="row noprint"><Print /><a className="button" href={`/api/files/report?code=${encodeURIComponent(r.code)}&month=${r.month}`}>Spreadsheet file</a></div>
      <p className="small muted">{revision ? `Version ${revision}. ` : 'Changes until the month ends. '}Only {words.many} in the mailroom bin count toward a stop.</p>
    </aside>
  )
}
function changed(c: { lines?: number; hours?: number; other?: string[] }) {
  const parts = [c.lines ? `${plural(c.lines, 'late item')} arrived` : '', !c.lines && c.hours ? `${plural(c.hours, 'late hour')} of camera time arrived` : '', ...(c.other ?? [])].filter(Boolean)
  return parts.join(' and ') || 'something was corrected'
}
function Level({ r, s, chute }: { r: Report; s: Stream; chute?: boolean }) {
  const parts = partsOf(r, s)
  return <><h3>Everything logged</h3>{parts.length ? <><Stack parts={parts} simulated={s.simulated} /><Key parts={parts} simulated={s.simulated} atLeast={chute} /></> : <p>Nothing yet.</p>}
    <details className="noprint"><summary>Every kind, as a table</summary><Items r={r} s={s} chute={chute} /></details></>
}
function Weights({ r, s }: { r: Report; s: Stream }) {
  const kinds = kindsIn(r, s).filter((k) => k.lead), max = Math.max(0.1, ...kinds.map((k) => s.weights[k.key]?.[1] ?? 0)) * 1.02
  return <><ul className="weights">{kinds.map((k) => <li key={k.key}><span>{k.name}</span><RangeBar lb={s.weights[k.key] ?? [0, 0]} max={max} simulated={s.simulated} /><strong>{pounds(s.weights[k.key] ?? [0, 0])}</strong><span className="small muted">{num(s.counts[k.key] ?? 0)} counted</span></li>)}</ul>{!s.simulated && cantTell(r, s) && <p className="small muted">The camera can’t tell the kinds of {words.one} apart, so the weight covers them all. It also misses some, and a hand count shows how many.</p>}</>
}
// The chute gives data and never material, so it has its own words and never touches the answer.
function Chute({ r, c, s, brief, more }: { r: Report; c: Stream; s: Stream | null; brief: boolean; more: string }) {
  const closed = c.counts.closed_bag ?? 0, same = s && s.simulated === c.simulated && s.lead + c.lead > 0
  return <section aria-labelledby="chute"><h2 id="chute">Trash chute <Sim on={c.simulated} /></h2>
    <p>{c.lead > 0 && same ? <>At least {percent(c.lead / (s.lead + c.lead))} of the {words.many} seen in this building went down the chute, where nobody can set them aside. </> : c.lead > 0 ? <>Nobody can set aside what goes down a chute. </> : null}
      {c.seen > 0 && closed > 0 && <>{percent(closed / c.seen)} of what fell was a closed bag, and the camera never guesses what is inside one. </>}So every number here is “at least”, and none of it counts toward a stop.</p>
    <Level r={r} s={c} chute />
    {!brief && <><h3>{words.many[0].toUpperCase() + words.many.slice(1)}, day by day</h3><Days days={daysOf(r, c)} simulated={c.simulated} word={words.many} />{c.busy && <><h3>When the chute is used</h3><Hours busy={c.busy} simulated={c.simulated} /></>}</>}
    <Trust r={r} s={c} />
    {brief && <p className="noprint"><Link href={more} scroll={false}>See the chute by day and hour</Link></p>}</section>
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
    {!missing && <span className="block small muted">{s.simulated ? 'It was on the whole time, so a day with nothing means nothing was thrown out.' : 'It was on the whole time. It misses some items, so a day with nothing doesn’t prove that nothing was thrown out.'}</span>}</dd></div>
    <div><dt>Items it was unsure about</dt><dd>{s.simulated || s.counts.unsure ? <>{num(s.counts.unsure ?? 0)} of {num(s.seen)} ({percent(s.unsure)})</> : 'None reported. The browser camera doesn’t report these, so this isn’t a sign that it was always sure.'}</dd></div></dl>
}
