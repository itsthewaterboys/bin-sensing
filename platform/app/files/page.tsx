import { settings } from '@/settings'
import { getDb } from '@/server/db'
import { cityAreas } from '@/server/files'
import { isMonth, monthBefore, monthOf } from '@/server/time'
import { monthChoices, monthName, num, Page, pounds, Sim } from '../parts'
import { needOperator } from '../session'
import { MonthPick } from '../ui'
export const metadata = { title: 'Files' }
export default async function Files({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const viewer = await needOperator(), now = new Date(), current = monthOf(now, 'America/New_York'), asked = (await searchParams).month
  const month = isMonth(asked) && asked < current ? asked : monthBefore(current), areas = await cityAreas(await getDb(), viewer, month, now), { rules } = settings
  return <Page title="Files to share" lead="Samples of what the city and the nano factory would receive. Finished months only, and nothing is sent from here." side={<MonthPick months={monthChoices(current).slice(1)} value={month} />}>
    <section><h2>For the city</h2><p>Only totals for a whole area. An area is held back when fewer than {rules.cityMinBuildings} buildings count {settings.words.many}, or when one building makes up more than {rules.cityMaxShare * 100}% of the total, because the total could give that building away.</p>
      <div className="scroll" tabIndex={0} role="region" aria-label="Areas"><table><thead><tr><th>Area</th><th>Buildings</th><th>In the file for {monthName(month)}</th></tr></thead><tbody>{areas.map((a) => <tr key={a.city + a.area + a.simulated}><td>{a.area}, {a.city} <Sim on={a.simulated} /></td><td>{a.buildings}</td><td>{a.held ? <strong>Held back. {a.held}.</strong> : a.kinds.map((k) => <span key={k.name} className="block">{k.name}: {k.held ? 'held back' : `${num(k.n)}, ${pounds(k.lb)}`}</span>)}</td></tr>)}</tbody></table></div>
      <p><a className="button" href={`/api/files/city?month=${month}`}>Download the city sample</a></p></section>
    <section><h2>For the nano factory</h2><p>Monthly totals by building, only for buildings that agreed to share them, with the weight of each month’s pickups.</p><p><a className="button" href={`/api/files/nano?month=${month}`}>Download the nano factory sample</a></p></section></Page>
}
