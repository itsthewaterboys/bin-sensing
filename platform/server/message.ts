// The message every device sends, version 1. Unknown fields are refused, so an image can't slip in.
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/)
// Whole hours only. A minute would make it easier to match a line to a person.
const hour = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:00(:00(\.0{1,3})?)?(Z|[+-]\d{2}:00)$/).refine((s) => !Number.isNaN(Date.parse(s)))

const camera = z.strictObject({
  id, source: z.literal('camera'), hour,
  kind: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
  count: z.int().min(1).max(20),
  confidence: z.number().min(0).max(1),
  size: z.enum(['small', 'medium', 'large']),
  model: z.string().regex(/^[a-z0-9][a-z0-9.-]{0,31}$/),
})
const staffTap = z.strictObject({ id, source: z.literal('staff_tap'), hour })
const pickup = z.strictObject({ id, source: z.literal('pickup'), hour, weight_lb: z.number().positive().max(2000) })
const tally = z.strictObject({ id, source: z.literal('package_tally'), hour, count: z.int().min(0).max(5000) })

export const line = z.discriminatedUnion('source', [camera, staffTap, pickup, tally])
export const healthLine = z.strictObject({ hour, view: z.enum(['clear', 'blocked', 'dark']) })
export const message = z.strictObject({
  message: z.literal(1),
  items: z.array(line).max(500).default([]),
  health: z.array(healthLine).max(500).default([]),
  waiting: z.int().min(0).max(1_000_000).default(0), // lines still on the device after this batch
})
export type Line = z.infer<typeof line>
export type Message = z.input<typeof message>
export const MAX_BYTES = 256 * 1024
export const jsonSchema = () => z.toJSONSchema(message, { io: 'input' })

export type Problem = { where: string; problem: string }
// Names the line and field, never the value, because a refused value could be private.
export function problems(error: z.ZodError): Problem[] {
  return error.issues.slice(0, 20).map((i) => ({
    where: i.path.join('.') || 'message',
    problem: i.code === 'unrecognized_keys' ? 'has a field this platform does not accept' : i.path.at(-1) === 'hour' ? 'must be a whole hour with a time zone' : 'is missing or not in the right form',
  }))
}
