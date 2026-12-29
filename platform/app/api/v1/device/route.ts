// A device asks who it is, with its own key. It learns its own name and nothing about the building's items.
import { getDb } from '@/server/db'
import { hash } from '@/server/ingest'
export const dynamic = 'force-dynamic'
export async function GET(request: Request) {
  const key = /^Bearer (bin_[A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '')?.[1]
  const [d] = key ? await (await getDb()).q(`select d.id, b.code, d.name, d.place, d.simulated from devices d join buildings b on b.id = d.building_id where d.key_hash = $1 and d.type = 'camera' and d.retired_at is null and b.withdrawn_at is null`, [hash(key)]) : []
  return d ? Response.json(d, { headers: { 'cache-control': 'no-store' } }) : Response.json({ error: 'This device key is not known.' }, { status: 401 })
}
