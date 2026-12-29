// A short fingerprint that changes when there is something new to show.
import { createHash } from 'node:crypto'
import { after } from 'next/server'
import { getBuilding, listBuildings, tidySoon } from '@/server/buildings'
import { getDb } from '@/server/db'
import { currentViewer } from '@/app/session'
import { NotFound } from '@/server/rules'

export async function GET(request: Request) {
  const viewer = await currentViewer()
  if (!viewer) return new Response(null, { status: 401 })
  const db = await getDb(), code = new URL(request.url).searchParams.get('code')
  after(() => tidySoon(db))
  try {
    const ids = code ? [(await getBuilding(db, viewer, code)).id] : (await listBuildings(db, viewer)).map((b) => b.id)
    const rows = await db.q(
      `select (select count(*)::int from records where building_id = b.id) as r, (select count(*)::int from records where building_id = b.id and undone_at is not null) as u,
       (select max(last_seen_at) from devices where building_id = b.id) as d, (select count(*)::int from hand_counts c join hand_checks h on h.id = c.check_id where h.building_id = b.id) as c,
       (select string_agg(status || round, '') from hand_checks where building_id = b.id) as s from buildings b where b.id = any($1::uuid[]) order by b.id`, [ids])
    return new Response(createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 16), { headers: { 'cache-control': 'no-store' } })
  } catch (e) { if (e instanceof NotFound) return new Response(null, { status: 404 }); throw e }
}
