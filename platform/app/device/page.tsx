import { listDevices } from '@/server/buildings'
import { getDb } from '@/server/db'
import { ALWAYS, materialSet } from '@/server/materials'
import { Empty, Page } from '../parts'
import { needOperator } from '../session'
import { BrowserDevice } from './run'
export const metadata = { title: 'Browser device' }
export default async function DevicePage() {
  const viewer = await needOperator(), db = await getDb(), list = (await listDevices(db, viewer)).filter((d) => d.type === 'camera' && !d.retired_at), { materials } = await materialSet(db)
  return <Page title="Use this browser as a device" lead="It sends the same message a camera would, and keeps lines here until the platform confirms them.">
    {list.length ? <BrowserDevice devices={list.sort((a, b) => a.code.localeCompare(b.code)).map((d) => ({ id: d.id, code: d.code, name: d.name, place: d.place!, simulated: d.simulated }))} kinds={[...materials.filter((m) => !m.retired).map((m) => ({ key: m.key, name: m.name, mixed: m.mixed })), ...Object.entries(ALWAYS).map(([key, name]) => ({ key, name }))]} /> : <Empty href="/new" link="Add a building">Add a building and a camera first.</Empty>}</Page>
}
