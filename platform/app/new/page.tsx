import Link from 'next/link'
import { settings } from '@/settings'
import { listHaulers } from '@/server/buildings'
import { getDb } from '@/server/db'
import { dayOf } from '@/server/time'
import { addBuilding } from '../actions'
import { Page } from '../parts'
import { needOperator } from '../session'
import { Form } from '../ui'
export const metadata = { title: 'Add a building' }
export default async function New() {
  const haulers = await listHaulers(await getDb(), await needOperator())
  return <Page title="Add a building" lead="After this you add its devices, then its people."><section className="narrow"><Form action={addBuilding} button="Add the building">
    <label>Code<input name="code" pattern="[A-Za-z0-9\-]{1,12}" required /><span className="hint">A short code such as 31. Don’t use the address.</span></label>
    <label>City<select name="city">{Object.entries(settings.cities).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}</select></label>
    <label>Area<input name="area" required placeholder="Area A" /><span className="hint">The city only sees totals for a whole area.</span></label>
    <label>Homes<input name="homes" inputMode="numeric" pattern="[0-9]*" required /></label>
    <label>Hauler<select name="hauler"><option value="">None yet</option>{haulers.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select><span className="hint"><Link href="/haulers">Add a hauler first</Link> if it isn’t listed.</span></label>
    <label>Is this a real building?<select name="madeUp"><option value="yes">No, it is made up</option><option value="no">Yes, it is real</option></select><span className="hint">Taps and pickups at a made-up building are marked as simulated.</span></label>
    <label>Day it agreed to take part<input type="date" name="agreedOn" required defaultValue={dayOf(new Date(), 'America/New_York')} /><span className="hint">A real building needs written consent and a posted notice first.</span></label>
    <label className="tick"><input type="checkbox" name="shareCity" />Include it in the city’s area totals</label><label className="tick"><input type="checkbox" name="shareNano" />Share its monthly totals with the nano factory</label></Form></section></Page>
}
