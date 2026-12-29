// A made-up scene in front of the simulated camera. Items fall, the camera gets a few looks at each, and the marks from
// those looks go through the same tracker the real camera uses. No picture is involved. Everything here is a guess
// except the two rates marked as measured.
import type { ItemLine } from './outbox'
import { Tracker, type Spotted } from './detector'
import { BIN, CHUTE, item, pick } from './simulated'

// How often an item can be spotted at all. Mailers and bags borrow the model's photo test (51 of 83, 98 of 107).
// A photo test isn't a bin, and nothing yet has spotted a closed bag, so the rest are placeholders.
const SPOTTABLE: Record<string, number> = { mailer: 51 / 83, plastic_bag: 98 / 107, closed_bag: 0.95 }
// An item lies in the bin for a while. In the chute it is gone in a moment, and blur hides it in some looks.
const PLACES = { bin: { looks: 14, clear: 0.85, mix: BIN }, chute: { looks: 4, clear: 0.8, mix: CHUTE } }
const GAP = 3000, LOOK = 100 // milliseconds between items, and between looks

export type Fell = { kind: string; looks: number; marks: number; line: ItemLine | null }
// The camera can't tell mailers apart, and it has no mark for "other" or "unsure" things.
const seenAs = (kind: string) => (kind.endsWith('_mailer') ? 'mailer' : kind in SPOTTABLE ? kind : null)

export function watch(kinds: string[], place: 'bin' | 'chute', r: () => number = Math.random): Fell[] {
  const tracker = new Tracker(), { looks, clear } = PLACES[place]
  return kinds.map((kind, n) => {
    const as = seenAs(kind), able = as !== null && r() < SPOTTABLE[as], look = Array.from({ length: 108 }, () => r() * 200 - 100), x = 40 + r() * 200, y = 40 + r() * 100
    let marks = 0, line: ItemLine | null = null
    for (let i = 0; i < looks; i++) {
      const found: Spotted[] = []
      if (able && r() < clear) {
        // Now and then one look calls a bag a mailer, or the other way round. The tracker settles it by majority.
        const slip = as !== 'closed_bag' && r() < 0.08, move = place === 'chute' ? i * 18 : r() * 4
        found.push({ cls: 0, kind: slip ? (as === 'mailer' ? 'plastic_bag' : 'mailer') : as, score: 0.6 + r() * 0.38, look, box: [x, y + move, x + 110, y + move + 90] })
      }
      marks += found.length
      for (const f of tracker.see(found, n * GAP + i * LOOK)) line = { ...item(f.kind, r), confidence: Math.round(f.score * 100) / 100 }
    }
    return { kind, looks, marks, line }
  })
}
export const drop = (n: number, place: 'bin' | 'chute', r: () => number = Math.random) => Array.from({ length: n }, () => pick(PLACES[place].mix, r))
