import { redirect } from 'next/navigation'
import { getDb } from '@/server/db'
import { needsCode } from '@/server/people'
import { setUp } from '../actions'
import { Page } from '../parts'
import { Form } from '../ui'
export const metadata = { title: 'Set up' }
export default async function Setup() {
  if ((await (await getDb()).q('select 1 from people limit 1')).length) redirect('/sign-in')
  return <Page title="Set up the platform" lead="Nobody is signed up yet. The first person becomes the operator."><section className="narrow">
    <Form action={setUp} button="Create the operator">{needsCode() && <label>Setup code<input name="code" type="password" autoComplete="off" required /><span className="hint">Set by whoever hosts this copy</span></label>}<label>Sign-in name<input name="name" pattern="[A-Za-z0-9\-]{2,32}" autoCapitalize="none" autoComplete="username" required /><span className="hint">Small letters, numbers and dashes. It doesn’t have to be your real name.</span></label>
      <label>Password<input name="password" type="password" minLength={10} autoComplete="new-password" required /><span className="hint">At least 10 characters</span></label></Form></section></Page>
}
