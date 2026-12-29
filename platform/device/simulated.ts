// A made-up camera. It invents items the way we guess a bin or chute would fill. None of it was measured.
import { lineId, wholeHour, type ItemLine } from './outbox'

export const MODEL = 'simulated-1'
export type Mix = Record<string, number>
export const BIN: Mix = { paper_mailer: 40, plastic_mailer: 29, plastic_bag: 25, unsure: 6 }
export const CHUTE: Mix = { closed_bag: 70, paper_mailer: 8, plastic_mailer: 7, plastic_bag: 6, other: 5, unsure: 4 }

// Repeatable, so the same sample month comes out every time.
export function random(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
export function pick(mix: Mix, r: () => number) {
  let at = r() * Object.values(mix).reduce((a, b) => a + b, 0)
  for (const [k, n] of Object.entries(mix)) if ((at -= n) < 0) return k
  return Object.keys(mix)[0]
}
export function item(kind: string, r: () => number = Math.random, hour = wholeHour(), id = lineId()): ItemLine {
  const s = r()
  const confidence = kind === 'unsure' ? 0.2 + r() * 0.2 : 0.55 + r() * 0.43
  return { id, source: 'camera', hour, kind, count: 1, confidence: Math.round(confidence * 100) / 100, size: s < 0.35 ? 'small' : s < 0.8 ? 'medium' : 'large', model: MODEL }
}
// How busy each hour is, from midnight. A guess: quiet nights and an evening rush.
export const DAY_SHAPE = [0, 0, 0, 0, 0, 0, 1, 3, 4, 3, 2, 3, 4, 3, 3, 4, 6, 9, 12, 12, 9, 6, 3, 1]
