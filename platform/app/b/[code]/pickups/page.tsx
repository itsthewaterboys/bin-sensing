import { notFound } from 'next/navigation'
import { settings } from '@/settings'
import { recentEntries } from '@/server/buildings'
import { may } from '@/server/rules'
import { logPickup, tapFull, undo } from '../../../actions'
import { num, Page, Sim, when } from '../../../parts'
import { needBuilding } from '../../../session'
import { Form, Live } from '../../../ui'
import { When } from '../../../when-fields'

export const metadata = { title: 'Pickups' }
export default async function Pickups({ params }: { params: Promise<{ code: string }> }) {
  const { viewer, db, b } = await needBuilding((await params).code)
  if (b.withdrawn_at) notFound()
  const entries = await recentEntries(db, viewer, b), code = <input type="hidden" name="code" value={b.code} />
  const pick = may(viewer, 'log pickup', b)
  return (
    <Page title="Pickups"><Live code={b.code} />
      {may(viewer, 'tap full', b) && <section className="fullbox"><Form action={tapFull} button="The bin is full" once>{code}</Form></section>}
      {pick && <section className="narrow"><h2>Log a pickup</h2><Form action={logPickup} button="Save the pickup" once>{code}<label>Weight of the {settings.words.many}, in pounds<input name="weight" inputMode="decimal" required /></label><When name={(p) => p.toLowerCase()} legend="Picked up" at={Date.now()} tz={b.timezone} /></Form></section>}
      <section><h2>Latest</h2>{entries.length ? <ul className="entries">{entries.map((e) => <li key={e.id}><span><strong>{e.source === 'pickup' ? `Pickup, ${num(e.weight_lb!)} lb` : 'Bin marked full'}</strong> <Sim on={e.simulated} /><span className="muted block small">{when(e.hour, b.timezone)}</span></span>
        {e.can_undo && <Form action={undo} button="Undo" kind="plain" label={`Undo ${e.source === 'pickup' ? 'the pickup' : 'the full mark'} from ${when(e.hour, b.timezone)}`}>{code}<input type="hidden" name="record" value={e.id} /></Form>}</li>)}</ul> : <p>Nothing yet.</p>}</section>
    </Page>
  )
}
