import { randomBytes } from 'node:crypto'
import { addBuilding, addDevice, getBuilding, saveHauler } from '../server/buildings'
import { migrate, openLocal, openServer, type Db } from '../server/db'
import { ingest } from '../server/ingest'
import { firstMaterials } from '../server/materials'
import type { Viewer } from '../server/rules'
import { HOUR } from '../server/time'

// Runs on the built-in database, or on a real Postgres when TEST_DATABASE_URL is set.
export async function freshDb(): Promise<Db> {
  const url = process.env.TEST_DATABASE_URL
  let db: Db
  if (url) {
    const schema = `t_${randomBytes(6).toString('hex')}`
    const admin = await openServer(url)
    await admin.q(`create schema ${schema}`)
    await admin.close()
    db = await openServer(`${url}${url.includes('?') ? '&' : '?'}options=-c%20search_path%3D${schema}`)
  } else db = await openLocal()
  await migrate(db)
  await firstMaterials(db)
  return db
}
export const boss: Viewer = { id: '00000000-0000-4000-8000-000000000000', label: 'Test operator', role: 'operator', haulerId: null, buildingIds: [] }
export async function person(db: Db, name: string, role: Viewer['role'], o: { hauler?: string; buildings?: string[] } = {}): Promise<Viewer> {
  const [p] = await db.q<{ id: string }>('insert into people (sign_in, label, role, hauler_id) values ($1, $1, $2, $3) returning id', [name, role, o.hauler ?? null])
  for (const b of o.buildings ?? []) await db.q('insert into person_buildings values ($1, $2)', [p.id, b])
  return { id: p.id, label: name, role, haulerId: o.hauler ?? null, buildingIds: o.buildings ?? [] }
}
export async function hauler(db: Db, name: string, stopLb = 20) {
  await saveHauler(db, boss, { name, stopLb })
  return (await db.q<{ id: string }>('select id from haulers where name = $1', [name]))[0].id
}
export async function building(db: Db, code: string, o: Partial<Parameters<typeof addBuilding>[2]> = {}) {
  await addBuilding(db, boss, { code, city: 'nyc', area: 'Area A', homes: 50, madeUp: false, agreedOn: '2027-01-01', shareCity: true, shareNano: true, ...o }, new Date('2027-12-31T12:00:00Z'))
  return getBuilding(db, boss, code)
}
export const camera = (db: Db, b: Awaited<ReturnType<typeof building>>, at: Date, o: { place?: string; simulated?: boolean } = {}) =>
  addDevice(db, boss, b, { name: 'Camera', type: 'camera', place: o.place ?? 'bin', simulated: o.simulated ?? false }, at)

let n = 0
export const iso = (at: Date | number) => new Date(at).toISOString().replace(':00.000Z', ':00Z')
export const cam = (kind: string, at: Date | number, o: object = {}) => ({ id: `line-${++n}-xxxxxxxx`, source: 'camera', hour: iso(at), kind, count: 1, confidence: 0.8, size: 'medium', model: 'test-1', ...o })
export const many = (kind: string, count: number, at: Date | number) => Array.from({ length: count }, () => cam(kind, at))
export const msg = (items: object[] = [], health: object[] = []) => ({ message: 1, items, health })
export async function send(db: Db, key: string, items: object[], now: Date, health: object[] = []) {
  for (let i = 0; i < Math.max(items.length, health.length, 1); i += 500) {
    const out = await ingest(db, key, msg(items.slice(i, i + 500), health.slice(i, i + 500)), now)
    if (out.status !== 200) throw new Error(JSON.stringify(out.body))
  }
}
export const on = (from: Date | number, to: Date | number) => { const out = []; for (let h = +from; h < +to; h += HOUR) out.push({ hour: iso(h), view: 'clear' }); return out }
export const utc = (s: string) => new Date(s)
export const addBoss = (db: Db) => db.q(`insert into people (id, sign_in, label, role) values ($1, 'boss', 'Test operator', 'operator')`, [boss.id])
