import { listDevices } from '@/server/buildings'
import { getDb } from '@/server/db'
import { ALWAYS, materialSet } from '@/server/materials'
import { Empty, Page } from '../parts'
import { needOperator } from '../session'
import { Path } from './run'
export const metadata = { title: 'The whole path' }
export default async function PathPage() {
  const viewer = await needOperator(), db = await getDb(), { materials } = await materialSet(db)
  const list = (await listDevices(db, viewer)).filter((d) => d.type === 'camera' && !d.retired_at && d.simulated).sort((a, b) => a.code.localeCompare(b.code) || a.place!.localeCompare(b.place!))
  return <Page title="Follow items from camera to report" eyebrow="Simulated" lead="A made-up batch goes past a simulated camera. From there on, it takes the same path a real one would.">
    {list.length ? <Path devices={list.map((d) => ({ id: d.id, code: d.code, name: d.name, place: d.place! }))} names={{ ...Object.fromEntries(materials.map((m) => [m.key, m.plural])), closed_bag: 'Closed bags', other: 'Other items', unsure: ALWAYS.unsure }} /> : <Empty href="/new" link="Add a building">Add a building and a simulated camera first.</Empty>}</Page>
}
