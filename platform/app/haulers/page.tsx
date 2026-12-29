import { notFound } from 'next/navigation'
import { listHaulers } from '@/server/buildings'
import { getDb } from '@/server/db'
import { saveHauler, setMyStop } from '../actions'
import { Page } from '../parts'
import { needViewer } from '../session'
import { Form } from '../ui'
export const metadata = { title: 'Stop weight' }
export default async function Haulers() {
  const viewer = await needViewer(), db = await getDb()
  if (viewer.role === 'hauler') {
    const [h] = await db.q<{ name: string; stop_weight_lb: number }>('select name, stop_weight_lb from haulers where id = $1', [viewer.haulerId])
    return <Page title="What makes a stop worth it?" lead={`${h.name} sets this line. Every report for your buildings is measured against it.`}><section className="narrow"><Form action={setMyStop} button="Save"><label>Pounds in a month<input name="stopLb" inputMode="decimal" defaultValue={h.stop_weight_lb} required /></label></Form></section></Page>
  }
  if (viewer.role !== 'operator') notFound()
  const list = await listHaulers(db, viewer)
  return <Page title="Haulers" lead="Each hauler has its own line for a stop. 20 lb is only an example, and no hauler has confirmed it."><section><ul className="entries">{list.map((h) => <li key={h.id}><strong>{h.name}</strong><Form action={saveHauler} button="Save" kind="plain" className="row"><input type="hidden" name="id" value={h.id} /><label>Worth a stop above<input name="stopLb" inputMode="decimal" defaultValue={h.stop_weight_lb} className="short" required aria-label={`Stop weight for ${h.name}, in pounds`} /> lb</label></Form></li>)}</ul></section>
    <section className="narrow"><h2>Add a hauler</h2><Form action={saveHauler} button="Add"><label>Name<input name="name" required maxLength={60} /></label><label>Worth a stop above, in pounds<input name="stopLb" inputMode="decimal" defaultValue="20" required /></label></Form></section></Page>
}
