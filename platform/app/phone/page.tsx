import { getDb } from '@/server/db'
import { ALWAYS, materialSet } from '@/server/materials'
import { Page } from '../parts'
import { Phone } from './run'
export const metadata = { title: 'Phone camera' }
// For a phone fixed over a bin. It holds only its own key, so nobody has to stay signed in on it.
export default async function PhonePage() {
  const { materials } = await materialSet(await getDb())
  return <Page title="Phone camera"><Phone kinds={[...materials.filter((m) => !m.retired).map((m) => ({ key: m.key, name: m.name, mixed: m.mixed })), ...Object.entries(ALWAYS).map(([key, name]) => ({ key, name }))]} /></Page>
}
