import { notFound } from 'next/navigation'
import { settings } from '@/settings'
import { viewCheck } from '@/server/checks'
import { materialSet } from '@/server/materials'
import { getReport } from '@/server/report'
import { may } from '@/server/rules'
import { HOUR, monthBefore, monthOf } from '@/server/time'
import { addCount, beginCheck, stopCheck } from '../../../actions'
import { Check } from '../../../check'
import { Page, when } from '../../../parts'
import { needBuilding } from '../../../session'
import { Form, Live } from '../../../ui'
import { When } from '../../../when-fields'

export const metadata = { title: 'Hand count' }
export default async function Count({ params }: { params: Promise<{ code: string }> }) {
  const { viewer, db, b } = await needBuilding((await params).code)
  if (!may(viewer, 'see lines', b) || b.withdrawn_at) notFound()
  const { words } = settings, now = new Date(), check = await viewCheck(db, viewer, b), { materials } = await materialSet(db)
  const counts = may(viewer, 'hand count', b), hide = check && viewer.role === 'staff', current = monthOf(now, b.timezone)
  const done = hide ? [] : [...(await getReport(db, b, current, now)).report.checks, ...(await getReport(db, b, monthBefore(current), now)).report.checks].map((c, i) => ({ c, i })).sort((x, y) => y.c.to - x.c.to || y.i - x.i).map(({ c }) => c)
  const code = <input type="hidden" name="code" value={b.code} />
  return (
    <Page title="Hand count" lead={`Once a month, two people count the same bag by hand. It shows how far off the camera is.`}><Live code={b.code} />
      {!check && counts && <section className="narrow"><h2>Start with a guess</h2><p>Look at the bag before anyone opens it. Once you start, the camera’s numbers are hidden until both people have counted.</p>
        <Form action={beginCheck} button="Save my guess and start">{code}<When name={(p) => `from${p}`} legend="Bag went in" at={done[0]?.to ?? +now - 24 * HOUR} tz={b.timezone} /><When name={(p) => `to${p}`} legend="Bag came out" at={+now} tz={b.timezone} />
          <label>How many {words.many} do you think are in it?<input name="guess" inputMode="numeric" pattern="[0-9]*" required /></label>
          <p className="hint">Items from the first and last hour may belong to the bag before or after, because only the hour is kept.</p></Form></section>}
      {!check && !counts && <p>No hand count is under way. Building staff start one from their own sign-in.</p>}
      {check && <section className="narrow"><h2>{check.recount ? 'Count the bag again' : 'Count the bag'}</h2><p>The bag from {when(check.from_hour, b.timezone)} to {when(check.to_hour, b.timezone)}.</p>
        {check.recount && check.counted < 2 && <div className="notice">The last two counts were more than 10% apart, so both people count again. That is normal with a full bag.</div>}
        {!counts ? <p>{check.counted} of 2 people have counted.</p> : check.mine ? <p><strong>Your count is in.</strong> A second person now counts the same bag from their own sign-in, without hearing your number.</p>
          : <Form key={check.round} action={addCount} button="Save my count">{code}<p>{check.counted ? 'One person has already counted. Don’t ask for their number.' : 'Count every item by kind. Use 0 if there are none.'}</p>
            {materials.filter((m) => !m.retired && !m.mixed).map((m) => <label key={m.key}>{m.plural}<input name={`n:${m.key}`} inputMode="numeric" pattern="[0-9]*" required /></label>)}</Form>}
        {counts && <Form action={stopCheck} button="Cancel this hand count" kind="link">{code}</Form>}</section>}
      {!hide && <section><h2>Finished</h2>{done.length ? done.map((c) => <Check key={c.id} c={c} r={{ timezone: b.timezone, materials }} />) : <p>None in the last two months.</p>}</section>}
    </Page>
  )
}
