// The material list and weight table. A change saves a new list and leaves old ones alone,
// so a finished report always keeps the weights it was made with.
import { z } from 'zod'
import { settings, type Material } from '../settings'
import type { Db } from './db'
import { Refused, type Viewer, must } from './rules'

export type MaterialSet = { id: number; created_at: Date; changed_by: string; note: string; materials: Material[] }
export const ALWAYS = { closed_bag: 'Closed bag', other: 'Other', unsure: 'Unsure' } as const

const range = z.tuple([z.number().positive().max(5000), z.number().positive().max(5000)]).refine(([a, b]) => a <= b, 'The lightest weight must not be above the heaviest')
const list = z.array(z.strictObject({
  key: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/), name: z.string().trim().min(1).max(40), plural: z.string().trim().min(1).max(40),
  lead: z.boolean(), mixed: z.boolean().optional(), retired: z.boolean().optional(),
  grams: z.strictObject({ small: range, medium: range, large: range }),
})).min(1).max(20)

export async function firstMaterials(db: Db) {
  await db.q(
    `insert into material_sets (changed_by, note, materials)
     select 'Settings file', 'Starting list, from published weights', $1::jsonb where not exists (select 1 from material_sets)`,
    [JSON.stringify(settings.materials)],
  )
  // A newer version can bring a kind an older database has never heard of, and a camera sending it would be refused.
  await db.q(
    `insert into material_sets (changed_by, note, materials)
     select 'Settings file', 'Added with an update: ' || (select string_agg(m->>'name', '; ') from jsonb_array_elements($1::jsonb) m where not s.materials @> jsonb_build_array(jsonb_build_object('key', m->>'key'))),
       s.materials || (select jsonb_agg(m) from jsonb_array_elements($1::jsonb) m where not s.materials @> jsonb_build_array(jsonb_build_object('key', m->>'key')))
     from (select materials from material_sets order by id desc limit 1) s
     where exists (select 1 from jsonb_array_elements($1::jsonb) m where not s.materials @> jsonb_build_array(jsonb_build_object('key', m->>'key')))`,
    [JSON.stringify(settings.materials)],
  )
}
export async function materialSet(db: Db, id?: number): Promise<MaterialSet> {
  const [row] = id
    ? await db.q<MaterialSet>('select * from material_sets where id = $1', [id])
    : await db.q<MaterialSet>('select * from material_sets order by id desc limit 1')
  return row
}
export const materialHistory = (db: Db, viewer: Viewer) => {
  must(viewer, 'run')
  return db.q<MaterialSet>('select * from material_sets order by id desc limit 50')
}

export async function saveMaterials(db: Db, viewer: Viewer, materials: unknown, note: string) {
  must(viewer, 'run')
  const parsed = list.safeParse(materials)
  if (!parsed.success) throw new Refused(parsed.error.issues[0].message.startsWith('The lightest') ? parsed.error.issues[0].message : 'Check the names and weights. Each needs a name and two weights above zero.')
  const next = parsed.data as Material[]
  if (new Set(next.map((m) => m.key)).size < next.length || next.some((m) => m.key in ALWAYS)) throw new Refused('Two materials share a name.')
  if (!note.trim()) throw new Refused('Say why the list changed, so the record makes sense later.')
  await db.tx(async (t) => {
    const before = await materialSet(t)
    // Devices may still be sending an old kind, so a kind is retired and never removed.
    if (before.materials.some((m) => !next.find((n) => n.key === m.key))) throw new Refused('A material can be retired but not removed.')
    await t.q('insert into material_sets (changed_by, note, materials) values ($1, $2, $3::jsonb)', [viewer.label, note.trim().slice(0, 200), JSON.stringify(next)])
  })
}
