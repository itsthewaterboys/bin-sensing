import { settings } from '@/settings'
import { listBuildings } from '@/server/buildings'
import { getDb } from '@/server/db'
import { cityAreas, cityFile, haulerFile, nanoFile } from '@/server/files'
import { materialSet } from '@/server/materials'
import { getReport } from '@/server/report'
import { isMonth, monthBefore, monthOf } from '@/server/time'
import { main, monthChoices, monthName, num, Page, pounds, Sim, Switch } from '../parts'
import { needOperator } from '../session'
import { MonthPick } from '../ui'
import { WhatIf } from './what-if'

export const metadata = { title: 'Supply' }
const { rules, words } = settings
const FOR = {
  stops: { name: 'Hauler', asks: 'How much builds up, and where?', left: 'Hours, single items, people and apartments.', file: haulerFile },
  city: { name: 'City', asks: 'What is happening across an area?', left: 'Single buildings, hours, people and apartments. Small and lopsided areas are held back.', file: cityFile },
  nano: { name: 'Nano factory', asks: 'Which material, and how much of it?', left: 'Hours, single items, people and apartments. Buildings that didn’t agree to share are left out.', file: nanoFile },
}
export default async function Supply({ searchParams }: { searchParams: Promise<{ month?: string; for?: string }> }) {
  const viewer = await needOperator(), db = await getDb(), now = new Date(), current = monthOf(now, 'America/New_York'), q = await searchParams
  const month = isMonth(q.month) && q.month < current ? q.month : monthBefore(current), who = q.for === 'city' || q.for === 'nano' ? q.for : 'stops'
  // The network's own month sets where the sliders start. Real buildings win over simulated ones and are never mixed with them.
  const reports = []
  for (const b of await listBuildings(db, viewer)) if (!b.withdrawn_at) reports.push((await getReport(db, b, month, now)).report)
  const streams = reports.map(main).filter((s) => !!s), real = streams.filter((s) => !s.simulated), used = real.length ? real : streams
  const { materials } = await materialSet(db), lead = materials.filter((m) => m.lead && !m.retired && (!m.mixed || used.some((s) => s.counts[m.key]))), sum = used.reduce((n, s) => n + s.lead, 0)
  const kinds = lead.map((m) => ({ name: m.plural, share: sum ? used.reduce((n, s) => n + (s.counts[m.key] ?? 0), 0) / sum : 1 / lead.length, grams: [Math.min(...Object.values(m.grams).map((g) => g[0])), Math.max(...Object.values(m.grams).map((g) => g[1]))] as [number, number], price: settings.supply.prices[m.key] ?? null }))
  const areas = await cityAreas(db, viewer, month, now), rows = (await FOR[who].file(db, viewer, month, now)).replace('\uFEFF', '').trim().split('\r\n'), at = (w: string) => `/supply?month=${month}&for=${w}`
  return <Page title="Is there enough nearby to be worth recovering?" lead={used.length ? <>In {monthName(month)}, {num(used.length)} mailroom bins took in {num(sum)} {words.many}. Move the sliders to see what more buildings would add. <Sim on={!real.length} /></> : 'No mailroom bin was counted this month, so the sliders start from a guess.'} side={<MonthPick months={monthChoices(current).slice(1)} value={month} keep={`for=${who}&`} />}>
    <div className="split"><WhatIf key={month} kinds={kinds} buildings={Math.max(1, used.length)} each={used.length ? Math.round(sum / used.length) : 200} supply={settings.supply} word={words.many} simulated={!real.length} />
      <aside className="panel" aria-labelledby="package"><h2 id="package">Data package</h2><Switch label="Who it is for" at={who} options={Object.entries(FOR).map(([k, v]) => [k, v.name, at(k)])} />
        <p>{FOR[who].asks}</p><pre className="sheet" tabIndex={0} aria-label="First rows of the file">{rows.slice(0, 7).join('\n')}{rows.length > 7 && `\nand ${rows.length - 7} more`}</pre>
        <p><strong>Left out on purpose</strong><span className="block muted">{FOR[who].left}</span></p>
        <a className="button solid" href={`/api/files/${who}?month=${month}`}>Download this sample</a><p className="small muted">Finished months only. Nothing is sent from here.</p></aside></div>
    <section><h2>What the city would see</h2><p>Only totals for a whole area. An area is held back when fewer than {rules.cityMinBuildings} buildings count {words.many}, or when one building makes up more than {rules.cityMaxShare * 100}% of the total, because the total could give that building away.</p>
      <div className="scroll" tabIndex={0} role="region" aria-label="Areas"><table><thead><tr><th>Area</th><th>Buildings</th><th>In the file for {monthName(month)}</th></tr></thead><tbody>{areas.map((a) => <tr key={a.city + a.area + a.simulated}><td>{a.area}, {a.city} <Sim on={a.simulated} /></td><td>{a.buildings}</td><td className="wrap">{a.held ? <strong>Held back. {a.held}.</strong> : a.kinds.map((k) => <span key={k.name} className="block">{k.name}: {k.held ? 'held back' : `${num(k.n)}, ${pounds(k.lb)}`}</span>)}</td></tr>)}</tbody></table></div></section></Page>
}
