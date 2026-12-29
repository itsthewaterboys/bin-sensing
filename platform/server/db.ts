// One small way to talk to Postgres. With no DATABASE_URL it runs Postgres inside this process,
// in a folder on this computer, so nobody needs an account or a server to try the platform.
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { PGlite } from '@electric-sql/pglite'

type Row = Record<string, any>
export type Db = {
  q<T = Row>(sql: string, params?: unknown[]): Promise<T[]>
  tx<T>(work: (db: Db) => Promise<T>): Promise<T>
  close(): Promise<void>
}

type Runner = { query(sql: string, params?: any[]): Promise<{ rows: any[] }> }
const inside = (r: Runner): Db => {
  const db: Db = {
    q: async (sql, params = []) => (await r.query(sql, params)).rows,
    tx: (work) => work(db), // already in a transaction
    close: async () => {},
  }
  return db
}

export async function openLocal(folder?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite')
  if (folder) mkdirSync(/* turbopackIgnore: true */ folder, { recursive: true })
  return around(await PGlite.create(folder ? { dataDir: folder } : {}))
}
export const around = (lite: PGlite): Db => ({
  q: async (sql, params = []) => (await lite.query(sql, params as any[])).rows as any[],
  tx: (work) => lite.transaction((t) => work(inside(t as unknown as Runner))) as Promise<any>,
  close: () => lite.close(),
})

export async function openServer(url: string): Promise<Db> {
  const { default: pg } = await import('pg')
  const pool = new pg.Pool({ connectionString: url, max: 5 })
  return {
    q: async (sql, params = []) => (await pool.query(sql, params as any[])).rows,
    tx: async (work) => {
      const client = await pool.connect()
      try {
        await client.query('begin')
        const out = await work(inside(client))
        await client.query('commit')
        return out
      } catch (e) {
        await client.query('rollback').catch(() => {})
        throw e
      } finally {
        client.release()
      }
    },
    close: () => pool.end(),
  }
}

export async function migrate(db: Db, dir = path.join(/* turbopackIgnore: true */ process.cwd(), 'db/migrations')) {
  await db.q('create table if not exists migrations (name text primary key, ran_at timestamptz not null default now())')
  await db.q('alter table migrations enable row level security')
  const done = new Set((await db.q<{ name: string }>('select name from migrations')).map((r) => r.name))
  for (const name of readdirSync(/* turbopackIgnore: true */ dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue
    await db.tx(async (t) => {
      // The local database takes one statement at a time, so the file is wrapped and sent whole.
      for (const part of splitSql(readFileSync(/* turbopackIgnore: true */ path.join(dir, name), 'utf8'))) await t.q(part)
      await t.q('insert into migrations (name) values ($1)', [name])
    })
  }
}

// Splits on semicolons that end a statement, leaving $$ blocks whole.
export function splitSql(text: string) {
  const parts: string[] = []
  let now = ''
  let block = false
  for (const line of text.replace(/^\s*--.*$/gm, '').split('\n')) {
    now += line + '\n'
    if ((line.match(/\$\$/g) ?? []).length % 2) block = !block
    if (!block && /;\s*(--.*)?$/.test(line)) { parts.push(now.trim()); now = '' }
  }
  if (now.trim()) parts.push(now.trim())
  return parts
}

export const localFolder = () => process.env.LOCAL_DATABASE ?? path.join(/* turbopackIgnore: true */ process.cwd(), '.data/db')

// One connection for the whole app, kept through reloads while developing.
const held = globalThis as unknown as { binDb?: Promise<Db> }
export function getDb(): Promise<Db> {
  held.binDb ??= (async () => {
    const url = process.env.DATABASE_URL
    const db = url ? await openServer(url) : await openLocal(localFolder())
    if (!url || process.env.MIGRATE === '1') await migrate(db)
    const { firstMaterials } = await import('./materials')
    await firstMaterials(db)
    return db
  })()
  held.binDb.catch(() => { held.binDb = undefined })
  return held.binDb
}
