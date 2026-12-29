import Link from 'next/link'
import { notFound } from 'next/navigation'
import { settings } from '@/settings'
import { listBuildings, listDevices } from '@/server/buildings'
import { getDb } from '@/server/db'
import { addRanges } from '@/server/estimate'
import { waiting, type Waiting } from '@/server/report'
import { may } from '@/server/rules'
import { monthBefore, monthOf } from '@/server/time'
import { ago, Empty, NAME, num, Page, percent, plural, pounds, RangeBar, Sim, Switch, when } from '../parts'
import { needViewer } from '../session'
import { Live } from '../ui'

export const metadata = { title: 'Stops' }
const { words, rules } = settings
const NEXT: Record<Waiting['answer'], string> = {
  worth: 'Even the low estimate is above the stop weight.', close: 'The stop weight falls inside the estimate.', not_yet: 'Even the high estimate is below the stop weight.',
  unknown: 'The camera missed too many hours to say.', none: '',
}
export default async function Stops({ searchParams }: { searchParams: Promise<{ city?: string; order?: string; at?: string }> }) {
  const viewer = await needViewer()
  if (viewer.role === 'staff') notFound()
  const db = await getDb(), now = new Date(), q = await searchParams, mine = (await listBuildings(db, viewer)).filter((b) => !b.withdrawn_at)
  const cities = [...new Set(mine.map((b) => b.city))], city = cities.includes(q.city ?? '') ? q.city! : null, order = q.order === 'most' ? 'most' : 'area'
  const all = []
  for (const b of mine.filter((b) => !city || b.city === city)) all.push({ b, w: await waiting(db, b, now) })
  const stops = all.filter((x): x is { b: (typeof mine)[0]; w: Waiting } => !!x.w), without = all.filter((x) => !x.w)
  stops.sort((x, y) => (order === 'most' ? y.w.lb[0] - x.w.lb[0] : x.b.city.localeCompare(y.b.city) || x.b.area.localeCompare(y.b.area)) || x.b.code.localeCompare(y.b.code))
  const at = (change: Record<string, string | null>) => { const s = new URLSearchParams(); for (const [k, v] of Object.entries({ city, order: order === 'most' ? 'most' : null, at: q.at ?? null, ...change })) if (v) s.set(k, v); const t = s.toString(); return t ? `/stops?${t}` : '/stops' }
  const ready = stops.filter((x) => x.w.answer === 'worth'), real = stops.filter((x) => !x.w.simulated), basis = real.length ? real : stops, lb = addRanges(basis.map((x) => x.w.lb))
  const even = stops.every((x) => x.w.simulated === stops[0].w.simulated) // one mark for the whole table is enough
  const max = Math.max(1, ...stops.map((x) => x.w.lb[1])), on = stops.find((x) => x.b.code === q.at) ?? [...stops].sort((x, y) => y.w.lb[0] / y.w.stopLb - x.w.lb[0] / x.w.stopLb)[0]
  const quiet = viewer.role === 'operator' ? new Set((await listDevices(db, viewer, undefined, now)).filter((d) => d.quiet && d.place === 'bin').map((d) => d.building_id)) : new Set<string>()
  const last = monthBefore(monthOf(now, 'America/New_York')), since = (w: Waiting, tz: string) => (w.pickedUp ? `since the pickup on ${when(w.from, tz)}` : `since ${when(w.from, tz)}, with no pickup logged`)
  return (
    <Page title={stops.length ? `${plural(basis.length, 'stop')}, ${pounds(lb)} of ${words.many} since the last pickups` : 'No stops yet'} eyebrow={viewer.role === 'hauler' ? viewer.label : 'All haulers'}
      lead={stops.length ? <>{ready.length ? `${plural(ready.length, 'building')} ${ready.length === 1 ? 'is' : 'are'} worth a stop now.` : 'None is worth a stop on its own yet.'} This is what cameras saw go into mailroom bins. How much of it staff set aside only shows when a pickup is weighed.</> : undefined}>
      <Live />
      {!stops.length && <Empty>None of these buildings has a camera on its mailroom bin.</Empty>}
      {stops.length > 0 && on && <>
        <div className="row spread">{cities.length > 1 && <Switch label="City" at={city ?? 'all'} options={[['all', 'All', at({ city: null, at: null })], ...cities.map((c) => [c, settings.cities[c]?.name ?? c, at({ city: c, at: null })] as [string, string, string])]} />}
          <Switch label="Order" at={order} options={[['area', 'By area', at({ order: null })], ['most', 'Most first', at({ order: 'most' })]]} /></div>
        <div className="split">
          <div className="stackup">
            <ol className="route" aria-label="Stops">{stops.map(({ b, w }) => { const side = Math.max(14, Math.sqrt(w.lb[1] / max) * 72); return <li key={b.id}><Link href={at({ at: b.code })} scroll={false} aria-current={b.id === on.b.id ? 'true' : undefined}>
              <span className="node"><i className={w.simulated ? 'sim' : ''} style={{ width: side, height: side }} /></span><strong><span className="sr">Building </span>{b.code}</strong><span className="small">{pounds(w.lb)}<span className="sr">, {NAME[w.answer]}</span></span></Link></li> })}</ol>
            <p className="small muted">A bigger square means more to collect. The platform keeps no addresses, so “by area” is a grouping and not a driving route.</p>
          </div>
          <aside className="panel black" aria-labelledby="stop"><h2 id="stop">Building {on.b.code} <Sim on={on.w.simulated} /></h2>
            <p className="figure">{pounds(on.w.lb)}</p><p>{plural(on.w.lead, words.one, words.many)}, {since(on.w, on.b.timezone)}.</p>
            <RangeBar lb={on.w.lb} max={Math.max(on.w.lb[1], on.w.stopLb * 1.5) * 1.02} line={on.w.stopLb} simulated={on.w.simulated} />
            <p><strong>{NAME[on.w.answer]}.</strong> {NEXT[on.w.answer]} {on.b.hauler ? `${on.b.hauler}’s line` : 'The line'} is {num(on.w.stopLb)} lb.</p>
            <dl className="slip"><div><dt>Where</dt><dd>{on.b.area}, {settings.cities[on.b.city]?.name}</dd></div><div><dt>Homes</dt><dd>{num(on.b.homes)}</dd></div><div><dt>Staff marked it full</dt><dd>{on.w.full ? when(on.w.full, on.b.timezone) : 'No'}</dd></div></dl>
            {(quiet.has(on.b.id) || on.w.missing > rules.largeGap) && <p>The camera had no clear view for {percent(on.w.missing)} of that time, so there may be more.</p>}
            <div className="row"><Link className="button" href={`/b/${on.b.code}/pickups`}>{may(viewer, 'log pickup', on.b) ? 'Log a pickup' : 'See pickups'}</Link><Link className="button" href={`/b/${on.b.code}`}>Open the report</Link></div></aside>
        </div>
        <div><div className="scroll" tabIndex={0} role="region" aria-label="All stops"><table><thead><tr><th>Building {even && <Sim on={stops[0].w.simulated} />}</th><th>Now</th><th className="num">{words.many[0].toUpperCase() + words.many.slice(1)}</th><th className="num">Estimate</th><th>Last pickup</th><th>Marked full</th><th className="num">No clear view</th></tr></thead>
              <tbody>{stops.map(({ b, w }) => <tr key={b.id} className={b.id === on.b.id ? 'picked' : ''}><td><strong>{b.code}</strong> <span className="muted small">{b.area}</span> {!even && <Sim on={w.simulated} />}</td><td><span className={`answer ${w.answer}`}>{NAME[w.answer]}</span></td><td className="num">{num(w.lead)}</td><td className="num">{pounds(w.lb)}</td><td>{w.pickedUp ? ago(w.from, +now) : 'None logged'}</td><td>{w.full ? ago(w.full, +now) : 'No'}</td><td className="num">{percent(w.missing)}</td></tr>)}</tbody></table></div>
            {without.length > 0 && <p className="small">Not a stop: {without.map(({ b }, i) => <span key={b.id}>{i > 0 && ', '}<Link href={`/b/${b.code}`}>Building {b.code}</Link></span>)}. {without.length === 1 ? 'It has' : 'They have'} no camera on a mailroom bin, and nothing can be set aside from a chute.</p>}
          </div>
        <section><h2>Last month, as a file</h2><p>One line for each building: {words.many}, estimated pounds, stop weight and what was picked up. No hours, items or people.</p><p><a className="button" href={`/api/files/stops?month=${last}`}>Download last month’s stops</a></p></section></>}
    </Page>
  )
}
