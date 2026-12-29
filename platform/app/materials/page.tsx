import { getDb } from '@/server/db'
import { materialHistory, materialSet } from '@/server/materials'
import { Page } from '../parts'
import { needOperator } from '../session'
import { Materials } from './edit'
export const metadata = { title: 'Materials' }
export default async function MaterialsPage() {
  const viewer = await needOperator(), db = await getDb(), now = await materialSet(db), history = await materialHistory(db, viewer)
  return <Page title="Materials and weights" lead="The lightest and heaviest weight for one item, in grams. The starting numbers are published figures. Replace them once about ten of each have been weighed.">
    <Materials key={now.id} start={now.materials} />
    <section><h2>What changed</h2><ul className="plain">{history.map((h) => <li key={h.id}>List {h.id}, {h.created_at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}, {h.changed_by}: {h.note}</li>)}</ul></section></Page>
}
