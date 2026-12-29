// The arithmetic behind a report, with no database and no clock, so it can be checked by hand.
import type { Material } from '../settings'
import { HOUR } from './time'

const LB = 453.59237
export type Range = [number, number]
export type Tally = { kind: string; size: string; n: number }

export function weigh(tallies: Tally[], materials: Material[]): Record<string, Range> {
  const out: Record<string, Range> = {}
  for (const t of tallies) {
    const grams = materials.find((m) => m.key === t.kind)?.grams[t.size as 'small']
    if (!grams) continue
    const now = (out[t.kind] ??= [0, 0])
    now[0] += (grams[0] * t.n) / LB
    now[1] += (grams[1] * t.n) / LB
  }
  return out
}
export const addRanges = (ranges: Range[]): Range => ranges.reduce((s, r) => [s[0] + r[0], s[1] + r[1]], [0, 0] as Range)

export type Gap = { from: number; to: number; why: 'silent' | 'view' | 'before' }
// Every whole hour in the month so far that the camera did not have a clear view.
export function gaps(from: number, to: number, seen: Map<number, string>, installedAt: number | null): { total: number; missing: number; gaps: Gap[] } {
  const list: Gap[] = []
  let total = 0, missing = 0
  for (let h = from; h + HOUR <= to; h += HOUR) {
    total++
    const view = seen.get(h)
    if (view === 'clear') continue
    missing++
    const why = view ? 'view' : installedAt === null || h + HOUR <= installedAt ? 'before' : 'silent'
    const last = list.at(-1)
    if (last && last.to === h && last.why === why) last.to = h + HOUR
    else list.push({ from: h, to: h + HOUR, why })
  }
  return { total, missing, gaps: list }
}

export type Answer = 'worth' | 'close' | 'not_yet' | 'unknown' | 'none'
// A month with large gaps never says "not yet", because the missing days could change the answer.
export function answer(lb: Range | null, stopLb: number, missingShare: number, largeGap: number): Answer {
  if (!lb) return 'none'
  if (lb[0] > stopLb) return 'worth'
  if (lb[1] >= stopLb) return 'close'
  return missingShare > largeGap ? 'unknown' : 'not_yet'
}

export type Counts = Record<string, number>
const total = (c: Counts, kinds: string[]) => kinds.reduce((s, k) => s + (c[k] ?? 0), 0)
// How far apart two hand counts are. Kinds are compared one by one, so opposite mistakes can't cancel out.
export function apart(a: Counts, b: Counts, kinds: string[]) {
  const most = Math.max(total(a, kinds), total(b, kinds))
  return most === 0 ? 0 : kinds.reduce((s, k) => s + Math.abs((a[k] ?? 0) - (b[k] ?? 0)), 0) / most
}
export type CheckResult = {
  hand: Counts; camera: Counts; handLead: number; cameraLead: number; guess: number
  off: number | null; guessOff: number | null; enough: boolean; passes: boolean | null; simulated: boolean
  over: Counts; under: Counts
}
export function compare(hands: Counts[], camera: Counts, guess: number, lead: string[], also: string[], rules: { passWithin: number; enoughItems: number }, simulated: boolean, mixed: string[] = []): CheckResult {
  const kinds = [...lead, ...also]
  const hand: Counts = Object.fromEntries(kinds.map((k) => [k, hands.reduce((s, h) => s + (h[k] ?? 0), 0) / hands.length]))
  const handLead = total(hand, lead), cameraLead = total(camera, [...lead, ...mixed]), some = mixed.filter((k) => camera[k])
  const off = handLead ? Math.abs(cameraLead - handLead) / handLead : null
  const enough = handLead >= rules.enoughItems
  const over: Counts = {}, under: Counts = {}
  // When the camera couldn't tell the kinds apart, only the total of the lead kinds can be right or wrong.
  for (const k of some.length ? also : kinds) { const d = (camera[k] ?? 0) - hand[k]; if (d > 0) over[k] = d; if (d < 0) under[k] = -d }
  return {
    hand, camera: Object.fromEntries([...kinds, ...some, 'unsure'].map((k) => [k, camera[k] ?? 0])), handLead, cameraLead, guess, off,
    guessOff: handLead ? Math.abs(guess - handLead) / handLead : null,
    enough, passes: off === null || !enough ? null : off <= rules.passWithin, simulated, over, under,
  }
}
