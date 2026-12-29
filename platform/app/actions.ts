'use server'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import * as B from '@/server/buildings'
import { cancelCheck, enterCount, startCheck } from '@/server/checks'
import { getDb, type Db } from '@/server/db'
import { saveMaterials } from '@/server/materials'
import { totals, type Totals } from '@/server/path'
import * as P from '@/server/people'
import { NotFound, Refused, type Viewer } from '@/server/rules'
import { currentToken, currentViewer, demo, dropSession, keepSession } from './session'

export type Reply = { ok?: string; error?: string; secret?: string; totals?: Totals; at?: number }
const text = (f: FormData, k: string) => { const v = f.get(k); return typeof v === 'string' ? v : '' }

// A form that was tampered with can carry a broken id. The database refuses it, and the person gets a plain sentence.
const BROKEN = ['22P02', '22021', '22003', '23503']
function refusal(e: unknown): Reply {
  if (e instanceof Refused || e instanceof NotFound) return { error: e.message, at: Date.now() }
  if (BROKEN.includes((e as { code?: string })?.code ?? '')) return { error: 'Reload the page and try again.', at: Date.now() }
  throw e
}
// Every action finds out who is asking, and the server's rules decide whether they may.
async function act(work: (db: Db, v: Viewer) => Promise<Reply | void>): Promise<Reply> {
  const db = await getDb(), viewer = await currentViewer()
  if (!viewer) redirect('/sign-in')
  try {
    const out = (await work(db, viewer)) ?? {}
    revalidatePath('/', 'layout')
    return { ...out, at: Date.now() }
  } catch (e) {
    return refusal(e)
  }
}
const inBuilding = (f: FormData, work: (db: Db, v: Viewer, b: Awaited<ReturnType<typeof B.getBuilding>>) => Promise<Reply | void>) =>
  act(async (db, v) => work(db, v, await B.getBuilding(db, v, text(f, 'code'))))

async function open(work: () => Promise<string>): Promise<Reply> {
  try { await keepSession(await work()) } catch (e) { return refusal(e) }
  redirect('/')
}
export const signIn = async (_: Reply, f: FormData) => open(async () => P.signIn(await getDb(), text(f, 'name'), text(f, 'password'), (await headers()).get('x-forwarded-for')?.split(',')[0] ?? 'local'))
export const setUp = async (_: Reply, f: FormData) => open(async () => { P.checkCode(text(f, 'code')); return P.firstOperator(await getDb(), text(f, 'name').trim().toLowerCase(), text(f, 'password')) })
export const join = async (_: Reply, f: FormData) => open(async () => P.useInvite(await getDb(), text(f, 'invite'), text(f, 'password')))
export const demoSignIn = async (f: FormData) => {
  if (!demo()) throw new Error('The demo is off')
  const db = await getDb()
  const [p] = await db.q<{ id: string }>('select id from people where id::text = $1 and demo and off_at is null', [text(f, 'person')])
  if (!p) redirect('/sign-in')
  await keepSession(await P.startSession(db, p.id))
  redirect('/')
}
export const signOut = async () => { const t = await currentToken(); if (t) await P.signOut(await getDb(), t); await dropSession(); redirect('/sign-in') }

export const tapFull = async (_: Reply, f: FormData) => inBuilding(f, async (db, v, b) => { await B.tapFull(db, v, b, text(f, 'id')); return { ok: 'Marked full. You can undo it below for a day.' } })
export const logPickup = async (_: Reply, f: FormData) => inBuilding(f, async (db, v, b) => { await B.logPickup(db, v, b, text(f, 'id'), text(f, 'weight'), `${text(f, 'day')}T${text(f, 'hour')}`); return { ok: 'Pickup saved. The report now includes it.' } })
export const undo = async (_: Reply, f: FormData) => inBuilding(f, async (db, v, b) => { await B.undo(db, v, b, text(f, 'record')); return { ok: 'Taken back.' } })
export const beginCheck = async (_: Reply, f: FormData) => inBuilding(f, async (db, v, b) => {
  const guess = text(f, 'guess').trim()
  await startCheck(db, v, b, `${text(f, 'fromDay')}T${text(f, 'fromHour')}`, `${text(f, 'toDay')}T${text(f, 'toHour')}`, /^\d+$/.test(guess) ? Number(guess) : null)
})
export const addCount = async (_: Reply, f: FormData) => inBuilding(f, async (db, v, b) => {
  const counts = Object.fromEntries([...f].filter(([k]) => k.startsWith('n:')).map(([k, x]) => [k.slice(2), typeof x === 'string' && /^\d+$/.test(x.trim()) ? Number(x) : NaN]))
  const out = await enterCount(db, v, b, counts)
  return { ok: out === 'done' ? 'Both counts are in. The result is below and in the report.' : out === 'recount' ? 'The two counts are more than 10% apart. Please both count again.' : 'Your count is in. Now a second person counts the same bag.' }
})
export const stopCheck = async (_: Reply, f: FormData) => inBuilding(f, async (db, v, b) => { await cancelCheck(db, v, b); return { ok: 'Hand count cancelled.' } })

export const addBuilding = async (_: Reply, f: FormData) => {
  const code = text(f, 'code').trim()
  const out = await act(async (db, v) => B.addBuilding(db, v, { code, city: text(f, 'city'), area: text(f, 'area'), homes: text(f, 'homes'), haulerId: text(f, 'hauler') || undefined, madeUp: text(f, 'madeUp') === 'yes', agreedOn: text(f, 'agreedOn'), shareCity: f.has('shareCity'), shareNano: f.has('shareNano'), note: text(f, 'note') }))
  if (!out.error) redirect(`/b/${encodeURIComponent(code)}/setup`)
  return out
}
export const addDevice = async (_: Reply, f: FormData) => inBuilding(f, async (db, v, b) => ({ ok: 'Device added. Copy its key now, because it is shown only once.', secret: (await B.addDevice(db, v, b, { name: text(f, 'name'), type: text(f, 'type'), place: text(f, 'place'), simulated: text(f, 'simulated') === 'yes' })).key }))
export const newKey = async (_: Reply, f: FormData) => act(async (db, v) => ({ ok: 'The old key has stopped working. Copy the new one now.', secret: await B.replaceKey(db, v, text(f, 'device')) }))
export const retireDevice = async (_: Reply, f: FormData) => act((db, v) => B.retireDevice(db, v, text(f, 'device')))
export const setSharing = async (_: Reply, f: FormData) => inBuilding(f, async (db, v, b) => { await B.setSharing(db, v, b, f.has('shareCity'), f.has('shareNano')); return { ok: 'Saved.' } })
export const withdraw = async (_: Reply, f: FormData) => inBuilding(f, async (db, v, b) => {
  if (text(f, 'confirm').trim() !== b.code) throw new Refused('Type the building’s code to confirm.')
  await B.withdraw(db, v, b)
})
export const deleteNow = async (_: Reply, f: FormData) => { const out = await inBuilding(f, (db, v, b) => B.deleteNow(db, v, b, text(f, 'confirm'))); if (!out.error) redirect('/buildings'); return out }
export const addPerson = async (_: Reply, f: FormData) => act(async (db, v) => ({
  ok: 'Person added. Send them this link. It works once, for seven days.',
  secret: `/join#${await P.addPerson(db, v, { signIn: text(f, 'signIn'), label: text(f, 'label'), role: text(f, 'role'), haulerId: text(f, 'hauler') || undefined, buildingIds: f.getAll('building').map(String) })}`,
}))
export const newInvite = async (_: Reply, f: FormData) => act(async (db, v) => ({ ok: 'Send them this link. It works once, for seven days.', secret: `/join#${await P.newInvite(db, v, text(f, 'person'))}` }))
export const turnOff = async (_: Reply, f: FormData) => act((db, v) => P.turnOff(db, v, text(f, 'person')))
export const saveHauler = async (_: Reply, f: FormData) => act(async (db, v) => { await B.saveHauler(db, v, { id: text(f, 'id') || undefined, name: text(f, 'name'), stopLb: text(f, 'stopLb') }); return { ok: 'Saved.' } })
export const setMyStop = async (_: Reply, f: FormData) => act(async (db, v) => { await B.setMyStopWeight(db, v, text(f, 'stopLb')); return { ok: 'Saved. Open months now use it. Finished reports keep the old one.' } })
export const changeMaterials = async (_: Reply, f: FormData) => act(async (db, v) => {
  let list: unknown
  try { list = JSON.parse(text(f, 'materials')) } catch { throw new Refused('Reload the page and try again.') }
  await saveMaterials(db, v, list, text(f, 'note')); return { ok: 'Saved as a new list. Finished reports keep the old weights.' }
})
// For the browser device. The operator hands a device's key to this one browser.
export const takeDevice = async (deviceId: string): Promise<Reply> => act(async (db, v) => ({ secret: await B.replaceKey(db, v, String(deviceId)) }))
// For the page that follows a batch of simulated items.
export const pathTotals = async (deviceId: string): Promise<Reply> => act(async (db, v) => ({ totals: await totals(db, v, String(deviceId)) }))
