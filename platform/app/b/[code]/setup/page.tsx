import Link from 'next/link'
import { settings } from '@/settings'
import { changesFor, consents, listDevices } from '@/server/buildings'
import { addDevice, deleteNow, newKey, retireDevice, setSharing, withdraw } from '../../../actions'
import { ago, Page, Sim } from '../../../parts'
import { needBuilding, needOperator } from '../../../session'
import { Form } from '../../../ui'

export const metadata = { title: 'Setup' }
export default async function Setup({ params }: { params: Promise<{ code: string }> }) {
  await needOperator()
  const { viewer, db, b } = await needBuilding((await params).code), code = <input type="hidden" name="code" value={b.code} />
  const [agreed, devices, changes] = [await consents(db, viewer, b), await listDevices(db, viewer, b), await changesFor(db, viewer, b)], now = agreed.find((c) => !c.ended_on)
  if (b.withdrawn_at) return <Page title={`Building ${b.code} is leaving`} lead={`Its consent has ended. Its devices have stopped, nobody else can see it, and everything about it is deleted by ${b.delete_after!.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.`}>
    <section className="narrow"><h2>Delete everything now</h2><p>This can’t be undone. Files that a hauler, the city or the nano factory already has stay with them.</p><Form action={deleteNow} button="Delete now" kind="danger">{code}<label>Type {b.code} to confirm<input name="confirm" required autoComplete="off" /></label></Form></section></Page>
  return (
    <Page title="Setup" lead={`Building ${b.code}, ${b.area}, ${settings.cities[b.city]?.name}. Hauler: ${b.hauler ?? 'none yet'}.`}>
      <section><h2>Devices</h2><ul className="entries">{devices.map((d) => <li key={d.id}><span><strong>{d.name}</strong> <Sim on={d.simulated} /><span className="muted small block">{d.type === 'camera' ? `Camera on the ${d.place}` : d.type.replace('_', ' ')}. {d.retired_at ? 'Retired' : `Last heard from: ${ago(d.last_seen_at)}`}</span></span>
        {!d.retired_at && <span className="row"><Form action={newKey} button="New key" kind="plain" label={`New key for ${d.name}`}><input type="hidden" name="device" value={d.id} /></Form><Form action={retireDevice} button="Retire" kind="plain" label={`Retire ${d.name}`}><input type="hidden" name="device" value={d.id} /></Form></span>}</li>)}</ul>
        <h3>Add a device</h3><Form action={addDevice} button="Add device" className="grid">{code}<label>Name<input name="name" placeholder="Mailroom bin camera" /></label>
          <label>What it is<select name="type"><option value="camera">Camera</option><option value="button">“Full” button</option><option value="scale">Pickup scale</option><option value="package_log">Package log</option></select></label>
          <label>If it is a camera, it watches<select name="place"><option value="bin">The mailroom bin</option><option value="chute">The trash chute</option></select></label>
          <label>Real or simulated<select name="simulated"><option value="yes">Simulated</option><option value="no">Real</option></select><span className="hint">This can’t be changed later.</span></label></Form></section>
      <section><h2>Consent</h2>{now ? <><p>Agreed on {now.granted_on}.{now.note && ` ${now.note}.`}</p><Form action={setSharing} button="Save sharing">{code}<label className="tick"><input type="checkbox" name="shareCity" defaultChecked={now.share_city} />Include it in the city’s area totals</label><label className="tick"><input type="checkbox" name="shareNano" defaultChecked={now.share_nano} />Share its monthly totals with the nano factory</label></Form></> : <p>There is no consent on file, so nothing is being saved.</p>}</section>
      <section className="narrow"><h2>The building wants to leave</h2><p>Its devices stop at once and only {settings.operator} can still see it. Everything is deleted within {settings.rules.deleteWithinDays} days.</p><Form action={withdraw} button="End consent" kind="danger">{code}<label>Type {b.code} to confirm<input name="confirm" required autoComplete="off" /></label></Form></section>
      <section><h2>What changed</h2><ul className="plain small">{changes.map((c, i) => <li key={i}>{c.at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}: {c.what}, by {c.by_whom}</li>)}</ul><p><Link href="/people">Add people for this building</Link></p></section>
    </Page>
  )
}
