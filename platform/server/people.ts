// Named sign-ins. Passwords are scrypt hashes, and sessions and invites are stored only as hashes.
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { Db } from './db'
import { hash } from './ingest'
import { Refused, must, type Viewer } from './rules'

const scrypt = promisify(scryptCb) as (p: string, s: Buffer, n: number, o: object) => Promise<Buffer>
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const token = () => randomBytes(32).toString('base64url')
const DAY = 86_400_000

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `${salt.toString('base64url')}.${(await scrypt(password.normalize('NFKC'), salt, 32, COST)).toString('base64url')}`
}
const NOBODY = `${'A'.repeat(22)}.${'A'.repeat(43)}`
async function matches(password: string, stored: string) {
  const [salt, want] = stored.split('.').map((x) => Buffer.from(x, 'base64url'))
  return timingSafeEqual(await scrypt(password.normalize('NFKC'), salt, 32, COST), want)
}

export async function startSession(db: Db, personId: string) {
  const t = token()
  await db.q('insert into sessions (token_hash, person_id, expires_at) values ($1, $2, $3)', [hash(t), personId, new Date(Date.now() + 30 * DAY)])
  return t
}
export async function signIn(db: Db, name: string, password: string, from: string): Promise<string> {
  const keys = [`name:${name.toLowerCase().slice(0, 40)}`, `from:${from.slice(0, 60)}`]
  const [{ n, m }] = await db.q<{ n: number; m: number }>(
    `select count(*) filter (where key = $1)::int as n, count(*) filter (where key = $2)::int as m from sign_in_tries where at > now() - interval '15 minutes'`, keys)
  if (n >= 8 || m >= 40) throw new Refused('Too many tries. Wait 15 minutes, then try again.')
  await db.q('insert into sign_in_tries (key) values ($1), ($2)', keys) // counted first, so tries at the same moment can't slip past
  const [person] = await db.q<{ id: string; password_hash: string | null }>('select id, password_hash from people where sign_in = $1 and off_at is null', [name.trim().toLowerCase()])
  const ok = await matches(password.slice(0, 200), person?.password_hash ?? NOBODY)
  if (!ok || !person?.password_hash) throw new Refused('That name and password don’t match.')
  // Only wrong tries count, so a busy office can't lock itself out.
  await db.q('delete from sign_in_tries where key = $1 or ctid = (select ctid from sign_in_tries where key = $2 order by at desc limit 1)', keys)
  return startSession(db, person.id)
}
export async function viewerFor(db: Db, sessionToken: string | undefined): Promise<Viewer | null> {
  if (!sessionToken) return null
  const [p] = await db.q<{ id: string; label: string; role: Viewer['role']; hauler_id: string | null; buildings: string[] | null }>(
    `select p.id, p.label, p.role, p.hauler_id, (select jsonb_agg(building_id) from person_buildings where person_id = p.id) as buildings
     from sessions s join people p on p.id = s.person_id where s.token_hash = $1 and s.expires_at > now() and p.off_at is null`, [hash(sessionToken)])
  return p ? { id: p.id, label: p.label, role: p.role, haulerId: p.hauler_id, buildingIds: p.buildings ?? [] } : null
}
export const signOut = (db: Db, sessionToken: string) => db.q('delete from sessions where token_hash = $1', [hash(sessionToken)])

export type Person = { id: string; sign_in: string; label: string; role: string; hauler: string | null; codes: string[] | null; ready: boolean; off_at: Date | null; demo: boolean }
export const listPeople = (db: Db, viewer: Viewer) => {
  must(viewer, 'run')
  return db.q<Person>(`select p.id, p.sign_in, p.label, p.role, h.name as hauler, p.password_hash is not null or p.demo as ready, p.off_at, p.demo,
    (select jsonb_agg(b.code order by b.code) from person_buildings x join buildings b on b.id = x.building_id where x.person_id = p.id) as codes
    from people p left join haulers h on h.id = p.hauler_id order by p.off_at nulls first, p.role desc, p.sign_in`)
}
// Adds a person and returns a one-time code. They use it once to choose a password.
export async function addPerson(db: Db, viewer: Viewer, p: { signIn: string; label: string; role: string; haulerId?: string; buildingIds?: string[] }) {
  must(viewer, 'run')
  const signInName = p.signIn.trim().toLowerCase()
  if (!/^[a-z0-9-]{2,32}$/.test(signInName)) throw new Refused('Use 2 to 32 small letters, numbers or dashes for the sign-in name.')
  if (!['operator', 'staff', 'hauler'].includes(p.role)) throw new Refused('Choose what this person does.')
  if (p.role === 'staff' && !p.buildingIds?.length) throw new Refused('Choose at least one building for staff.')
  if (p.role === 'hauler' && !p.haulerId) throw new Refused('Choose which hauler they work for.')
  const code = token()
  await db.tx(async (t) => {
    const rows = await t.q<{ id: string }>(
      `insert into people (sign_in, label, role, hauler_id, invite_hash, invite_until) values ($1, $2, $3, $4, $5, $6) on conflict (sign_in) do nothing returning id`,
      [signInName, p.label.trim().slice(0, 60) || signInName, p.role, p.role === 'hauler' ? p.haulerId : null, hash(code), new Date(Date.now() + 7 * DAY)])
    if (!rows.length) throw new Refused('That sign-in name is taken.')
    if (p.role === 'staff') for (const id of p.buildingIds!) await t.q('insert into person_buildings values ($1, $2)', [rows[0].id, id])
  })
  return code
}
export async function newInvite(db: Db, viewer: Viewer, personId: string) {
  must(viewer, 'run')
  const code = token()
  const rows = await db.q('update people set invite_hash = $2, invite_until = $3 where id = $1 and off_at is null and not demo returning id', [personId, hash(code), new Date(Date.now() + 7 * DAY)])
  if (!rows.length) throw new Refused('That person can’t get a new link.')
  return code
}
export async function useInvite(db: Db, code: string, password: string) {
  if (password.length < 10) throw new Refused('Use at least 10 characters.')
  if (password.length > 200) throw new Refused('That password is too long.')
  const hashed = await hashPassword(password)
  return db.tx(async (t) => {
    const [p] = await t.q<{ id: string }>('update people set password_hash = $2, invite_hash = null, invite_until = null where invite_hash = $1 and invite_until > now() and off_at is null returning id', [hash(code), hashed])
    if (!p) throw new Refused('This link has been used or is out of date. Ask for a new one.')
    await t.q('delete from sessions where person_id = $1', [p.id])
    return startSession(t, p.id)
  })
}
export async function turnOff(db: Db, viewer: Viewer, personId: string) {
  must(viewer, 'run')
  if (personId === viewer.id) throw new Refused('You can’t turn off your own sign-in.')
  await db.tx(async (t) => {
    await t.q('update people set off_at = now(), invite_hash = null where id = $1', [personId])
    await t.q('delete from sessions where person_id = $1', [personId])
  })
}
// The very first operator, from the setup screen. Works only while there is nobody.
// On a public address, whoever came first would own the platform. So a hosted copy needs a setup code that only its owner has.
export const needsCode = () => !!process.env.DATABASE_URL || !!process.env.SETUP_CODE
export function checkCode(given: string) {
  if (!needsCode()) return
  const want = process.env.SETUP_CODE ?? ''
  if (want.length < 16) throw new Refused('This hosted copy has no setup code yet. Whoever hosts it has to set SETUP_CODE, at least 16 characters long.')
  const same = (v: string) => createHash('sha256').update(v).digest()
  if (!timingSafeEqual(same(given.trim()), same(want))) throw new Refused('That setup code is not right.')
}
export async function firstOperator(db: Db, signInName: string, password: string) {
  if (!/^[a-z0-9-]{2,32}$/.test(signInName)) throw new Refused('Use 2 to 32 small letters, numbers or dashes for the sign-in name.')
  if (password.length < 10 || password.length > 200) throw new Refused('Use 10 to 200 characters for the password.')
  const hashed = await hashPassword(password)
  return db.tx(async (t) => {
    await t.q('lock table people in exclusive mode')
    if ((await t.q('select 1 from people limit 1')).length) throw new Refused('This platform is already set up.')
    const [p] = await t.q<{ id: string }>(`insert into people (sign_in, label, role, password_hash) values ($1, $1, 'operator', $2) returning id`, [signInName, hashed])
    return startSession(t, p.id)
  })
}
