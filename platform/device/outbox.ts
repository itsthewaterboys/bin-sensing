// Runs on the device. Lines wait here until the platform confirms them, so a lost connection loses nothing.
// Used as it is by the simulated device, the browser camera and, later, the Raspberry Pi's helper.
export type ItemLine = {
  id: string; source: 'camera'; hour: string; kind: string; count: number; confidence: number; size: 'small' | 'medium' | 'large'; model: string
}
export type HealthLine = { hour: string; view: 'clear' | 'blocked' | 'dark' }
export type State = { items: ItemLine[]; health: HealthLine[]; refused: number }
export type Reply = { status: number }
export type Sender = (body: { message: 1; items: ItemLine[]; health: HealthLine[]; waiting: number }) => Promise<Reply>
export type Result = 'sent' | 'offline' | 'stopped'

const BATCH = 100
export const wholeHour = (at = Date.now()) => new Date(Math.floor(at / 3_600_000) * 3_600_000).toISOString().replace(':00.000Z', ':00Z')
export const lineId = () => crypto.randomUUID()

export class Outbox {
  private busy: Promise<Result> | null = null
  constructor(public state: State, private save: (s: State) => void, private send: Sender) {}
  static empty = (): State => ({ items: [], health: [], refused: 0 })

  get waiting() { return this.state.items.length + this.state.health.length }
  add(item: ItemLine) { this.state.items.push(item); this.save(this.state) }
  // One line an hour while it is on, so "nothing was thrown out" and "the camera was off" look different.
  on(view: HealthLine['view'] = 'clear', hour = wholeHour()) {
    const same = this.state.health.find((h) => h.hour === hour)
    if (!same) this.state.health.push({ hour, view })
    else if (same.view === 'clear') same.view = view
    this.save(this.state)
  }

  flush(): Promise<Result> {
    this.busy ??= this.run().finally(() => { this.busy = null })
    return this.busy
  }
  private async run(): Promise<Result> {
    while (this.waiting) {
      const out = await this.push(this.state.items.slice(0, BATCH), this.state.health.slice(0, BATCH))
      if (out !== 'sent') return out
    }
    return 'sent'
  }
  private async push(items: ItemLine[], health: HealthLine[]): Promise<Result> {
    let reply: Reply
    try { reply = await this.send({ message: 1, items, health, waiting: Math.max(0, this.waiting - items.length - health.length) }) }
    catch { return 'offline' }
    if (reply.status === 200) { this.drop(items, health); return 'sent' }
    if (reply.status === 401 || reply.status === 403) return 'stopped'
    if (reply.status !== 422 && reply.status !== 413) return 'offline'
    // One bad line must not hold up the rest, so halve the batch until it is alone, then set it aside.
    if (items.length + health.length <= 1) { this.drop(items, health); this.state.refused++; this.save(this.state); return 'sent' }
    const parts: [ItemLine[], HealthLine[]][] = items.length && health.length ? [[items, []], [[], health]]
      : items.length ? [[items.slice(0, items.length >> 1), []], [items.slice(items.length >> 1), []]]
      : [[[], health.slice(0, health.length >> 1)], [[], health.slice(health.length >> 1)]]
    for (const [i, h] of parts) { const out = await this.push(i, h); if (out !== 'sent') return out }
    return 'sent'
  }
  private drop(items: ItemLine[], health: HealthLine[]) {
    const ids = new Set(items.map((i) => i.id)), sent = new Set(health)
    this.state.items = this.state.items.filter((i) => !ids.has(i.id))
    this.state.health = this.state.health.filter((h) => !sent.has(h))
    this.save(this.state)
  }
}

export const httpSender = (url: string, key: string): Sender => async (body) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
  return { status: r.status }
}
