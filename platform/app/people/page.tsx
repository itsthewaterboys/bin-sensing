import { listBuildings, listHaulers } from '@/server/buildings'
import { getDb } from '@/server/db'
import { listPeople } from '@/server/people'
import { addPerson, newInvite, turnOff } from '../actions'
import { Page } from '../parts'
import { needOperator } from '../session'
import { Form } from '../ui'
export const metadata = { title: 'People' }
const ROLE: Record<string, string> = { operator: 'Operator', staff: 'Building staff', hauler: 'Hauler' }
export default async function People() {
  const viewer = await needOperator(), db = await getDb(), [people, buildings, haulers] = [await listPeople(db, viewer), (await listBuildings(db, viewer)).filter((b) => !b.withdrawn_at), await listHaulers(db, viewer)]
  return <Page title="People" lead="Residents never need a sign-in.">
    <section className="narrow"><h2>Add a person</h2><Form action={addPerson} button="Add and get a link"><label>Sign-in name<input name="signIn" pattern="[A-Za-z0-9\-]{2,32}" autoCapitalize="none" required /><span className="hint">Such as super-31. It doesn’t have to be their real name.</span></label><label>Shown as<input name="label" maxLength={60} placeholder="Super, Building 31" /></label>
      <label>What they do<select name="role" defaultValue="staff">{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <fieldset><legend>Buildings, for staff</legend><div className="ticks">{buildings.map((b) => <label key={b.id} className="tick"><input type="checkbox" name="building" value={b.id} />{b.code}</label>)}</div></fieldset>
      <label>Company, for a hauler<select name="hauler"><option value="">None</option>{haulers.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label></Form></section>
    <section><h2>Everyone</h2><ul className="entries">{people.map((p) => <li key={p.id}><span><strong>{p.label}</strong><span className="muted small block">{ROLE[p.role]}{p.hauler && `, ${p.hauler}`}{p.codes && `, Building ${p.codes.join(', ')}`}. {p.off_at ? 'Turned off' : p.demo ? 'Demo sign-in' : p.ready ? `Signs in as ${p.sign_in}` : 'Has not used their link yet'}</span></span>
      {!p.off_at && p.id !== viewer.id && <span className="row">{!p.demo && <Form action={newInvite} button="New link" kind="plain" label={`New link for ${p.label}`}><input type="hidden" name="person" value={p.id} /></Form>}<Form action={turnOff} button="Turn off" kind="plain" label={`Turn off ${p.label}`}><input type="hidden" name="person" value={p.id} /></Form></span>}</li>)}</ul></section></Page>
}
