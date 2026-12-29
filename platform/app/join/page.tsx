import { join } from '../actions'
import { Page } from '../parts'
import { Form, JoinCode } from '../ui'
export const metadata = { title: 'Choose a password' }
export default function Join() {
  return <Page title="Choose a password" lead="Your link works once. After this, you sign in with your name and password."><section className="narrow">
    <Form action={join} button="Save and sign in"><JoinCode /><label>Password<input name="password" type="password" minLength={10} autoComplete="new-password" required /><span className="hint">At least 10 characters</span></label></Form></section></Page>
}
