import { redirect } from 'next/navigation'
import { getDb } from '@/server/db'
import { demoSignIn, signIn } from '../actions'
import { Page } from '../parts'
import { currentViewer, demo } from '../session'
import { Form } from '../ui'

export const metadata = { title: 'Sign in' }
export default async function SignIn() {
  if (await currentViewer()) redirect('/')
  const db = await getDb()
  const [{ n }] = await db.q<{ n: number }>('select count(*)::int as n from people')
  if (!n) redirect('/setup')
  const people = demo() ? await db.q<{ id: string; label: string; role: string }>(`select id, label, role from people where demo and off_at is null order by role = 'operator' desc, role, sign_in`) : []
  return (
    <Page title="Sign in">
      {people.length > 0 && <section className="demo"><h2>Try it as someone</h2><p>These sign-ins are made up, and so is everything they show.</p>
        <form action={demoSignIn} className="form row"><label>Person <select name="person">{people.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label><button className="main">Open</button></form></section>}
      <section className="narrow">{people.length > 0 && <h2>With your own name</h2>}
        <Form action={signIn} button="Sign in" kind={people.length ? 'plain' : 'main'}>
          <label>Sign-in name<input name="name" autoComplete="username" autoCapitalize="none" required /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required /></label></Form></section>
    </Page>
  )
}
