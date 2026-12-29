// Runs the trained spotting model in the browser. Pictures stay in this file's memory and go nowhere.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Step = { type: string; out: string; ins: string[]; kernel?: any; bias?: any; stride?: number; size?: any; pad?: number }
export type Net = { tf: any; size: number; steps: Step[]; outputs: string[]; last: Record<string, number> }
export type Found = { cls: number; score: number; box: number[] }
export const BAG = 2 // 0 and 1 are kinds of mailer, 3 is a box. Only bags are reliable enough to log.

export async function loadTf(): Promise<any> {
  const w = window as any
  // The library assigns this name while loading and falls back to eval, which our security rules block, if it is missing.
  w.regeneratorRuntime ??= null
  if (!w.tf?.ready) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/model/tf.min.js'; s.onload = ok; s.onerror = no; document.head.append(s) })
  await w.tf.ready()
  return w.tf
}
export async function loadNet(url: string, tf: any): Promise<Net> {
  const model = await (await fetch(url)).json()
  const half = new Uint16Array(Uint8Array.from(atob(model.weights), (c) => c.charCodeAt(0)).buffer)
  const floats = Float32Array.from(half, (h) => { const sign = h & 0x8000 ? -1 : 1, exp = (h >> 10) & 31, frac = h & 1023; return exp ? sign * (1 + frac / 1024) * 2 ** (exp - 15) : sign * frac * 2 ** -24 })
  const tensor = ([start, shape]: [number, number[]]) => tf.tensor(floats.subarray(start, start + shape.reduce((a, b) => a * b, 1)), shape)
  const steps: Step[] = model.ops.map((op: any[]) => (op[0] === 'conv' || op[0] === 'dw' ? { type: op[0], out: op[1], ins: op[2], kernel: tensor(op[3]), bias: tensor(op[4]), stride: op[5], pad: op[6] } : { type: op[0], out: op[1], ins: op[2], size: op[3], pad: op[4] }))
  const last: Record<string, number> = {}
  steps.forEach((s, i) => s.ins.forEach((n) => { last[n] = i }))
  model.outputs.forEach((n: string) => { last[n] = Infinity })
  return { tf, size: model.size, steps, outputs: model.outputs, last }
}
function run(net: Net, x: any): any[] {
  const { tf } = net
  return tf.tidy(() => {
    const part = (r: number, c: number) => tf.stridedSlice(x, [r, c, 0], [net.size, net.size, 3], [2, 2, 1])
    const v: Record<string, any> = { x: tf.concat([part(0, 0), part(1, 0), part(0, 1), part(1, 1)], 2).expandDims(0) }
    net.steps.forEach((s, i) => {
      const [a, b] = s.ins.map((n) => v[n]), pad = s.pad ? [[0, 0], [s.pad, s.pad], [s.pad, s.pad], [0, 0]] : 'valid'
      const ops: Record<string, () => any> = {
        conv: () => tf.conv2d(a, s.kernel, s.stride, pad).add(s.bias), dw: () => tf.depthwiseConv2d(a, s.kernel, s.stride, pad).add(s.bias),
        Sigmoid: () => a.sigmoid(), Mul: () => a.mul(b), Add: () => a.add(b), Concat: () => tf.concat(s.ins.map((n) => v[n]), 3),
        MaxPool: () => tf.maxPool(a, s.size, 1, 'same'), Up: () => tf.image.resizeNearestNeighbor(a, [a.shape[1] * 2, a.shape[2] * 2]),
      }
      v[s.out] = ops[s.type]()
      s.ins.forEach((n) => { if (net.last[n] === i && v[n]) { v[n].dispose(); delete v[n] } })
    })
    return net.outputs.map((n) => v[n])
  })
}
export function overlap(a: number[], b: number[]) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1])
  if (w <= 0 || h <= 0) return 0
  const area = (r: number[]) => (r[2] - r[0]) * (r[3] - r[1])
  return (w * h) / (area(a) + area(b) - w * h)
}
export function decode(size: number, arrays: ArrayLike<number>[], least: number): Found[] {
  const found: Found[] = []
  ;[8, 16, 32].forEach((stride, k) => {
    const n = size / stride, d = arrays[k]
    for (let gy = 0; gy < n; gy++) for (let gx = 0; gx < n; gx++) {
      const o = (gy * n + gx) * 9
      let cls = 0
      for (let c = 1; c < 4; c++) if (d[o + 5 + c] > d[o + 5 + cls]) cls = c
      const score = d[o + 4] * d[o + 5 + cls]
      if (score < least) continue
      const cx = (d[o] + gx) * stride, cy = (d[o + 1] + gy) * stride, w = Math.exp(d[o + 2]) * stride, h = Math.exp(d[o + 3]) * stride
      found.push({ cls, score, box: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2] })
    }
  })
  const kept: Found[] = []
  for (const f of found.sort((a, b) => b.score - a.score)) if (kept.length < 30 && kept.every((k) => overlap(k.box, f.box) < 0.5)) kept.push(f)
  return kept
}
export async function look(net: Net, source: CanvasImageSource, w: number, h: number, small: HTMLCanvasElement): Promise<{ found: Found[]; light: number }> {
  const scale = net.size / Math.max(w, h), pen = small.getContext('2d', { willReadFrequently: true })!
  small.width = small.height = net.size
  pen.fillStyle = 'rgb(114,114,114)'; pen.fillRect(0, 0, net.size, net.size)
  const [sw, sh] = [Math.round(w * scale), Math.round(h * scale)]
  pen.drawImage(source, 0, 0, sw, sh)
  const px = pen.getImageData(0, 0, sw, sh).data
  let light = 0
  for (let i = 0; i < px.length; i += 400) light += px[i] + px[i + 1] + px[i + 2]
  light /= (px.length / 400) * 3
  const x = net.tf.tidy(() => net.tf.browser.fromPixels(small).toFloat().reverse(2)), out = run(net, x)
  x.dispose()
  const arrays = await Promise.all(out.map((t) => t.data()))
  out.forEach((t) => t.dispose())
  return { found: decode(net.size, arrays, 0.4).map((f) => ({ ...f, box: f.box.map((v) => v / scale) })), light }
}

// An item is logged once, after three looks in a row that overlap, and forgotten soon after it leaves.
export class Tracker {
  private tracks: { box: number[]; seen: number; hits: number; score: number; logged: boolean }[] = []
  see(found: Found[], now: number, patience = 1500): Found[] {
    this.tracks = this.tracks.filter((t) => now - t.seen < patience)
    const free = new Set(this.tracks), fresh: Found[] = []
    for (const f of found) {
      let best = null, most = 0.3
      for (const t of free) { const o = overlap(t.box, f.box); if (o > most) { best = t; most = o } }
      if (best) { free.delete(best); best.box = f.box; best.seen = now; best.hits++; best.score = Math.max(best.score, f.score) }
      else { best = { box: f.box, seen: now, hits: 1, score: f.score, logged: false }; this.tracks.push(best) }
      if (!best.logged && best.hits >= 3) { best.logged = true; fresh.push({ ...f, score: best.score }) }
    }
    return fresh
  }
}
