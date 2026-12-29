import { after } from 'next/server'
import { tidy } from '@/server/buildings'
import { getDb } from '@/server/db'
import { ingest } from '@/server/ingest'
import { MAX_BYTES } from '@/server/message'

export const dynamic = 'force-dynamic'
const no = (status: number, error: string) => Response.json({ error }, { status })

export async function POST(request: Request) {
  const key = /^Bearer (bin_[A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? null
  if (!key) return no(401, 'Send the device key as a bearer token.')
  // Read with a limit, because a declared length can be wrong.
  let text = '', size = 0
  const decoder = new TextDecoder()
  for await (const part of (request.body ?? []) as AsyncIterable<Uint8Array>) {
    size += part.byteLength
    if (size > MAX_BYTES) return no(413, 'That message is too large. Send fewer lines at once.')
    text += decoder.decode(part, { stream: true })
  }
  let body: unknown
  try { body = JSON.parse(text + decoder.decode()) } catch { return no(422, 'The message is not valid JSON.') }
  const db = await getDb()
  const out = await ingest(db, key, body)
  after(() => tidy(db).catch((e) => console.error('Tidying failed', e)))
  return Response.json(out.body, { status: out.status })
}
