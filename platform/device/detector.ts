// Runs the trained spotting model (NanoDet-Plus) in the browser. Pictures stay in this file's memory and go nowhere.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Step = { type: string; out: string; ins: string[]; kernel?: any; bias?: any; stride?: number; size?: any; pad?: number }
export type Net = { tf: any; size: number; names: string[]; least: number[]; steps: Step[]; outputs: string[]; last: Record<string, number> }
export type Found = { cls: number; score: number; box: number[]; look?: number[] } // look: a rough 6 by 6 color pattern, never sent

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
  return { tf, size: model.size, names: model.names, least: model.thresholds, steps, outputs: model.outputs, last }
}
function run(net: Net, x: any): any[] {
  const { tf } = net
  return tf.tidy(() => {
    const v: Record<string, any> = { x: x.sub([103.53, 116.28, 123.675]).div([57.375, 57.12, 58.395]).expandDims(0) }
    net.steps.forEach((s, i) => {
      const [a, b] = s.ins.map((n) => v[n]), pad = s.pad ? [[0, 0], [s.pad, s.pad], [s.pad, s.pad], [0, 0]] : 'valid'
      const ops: Record<string, () => any> = {
        conv: () => tf.conv2d(a, s.kernel, s.stride, pad).add(s.bias), dw: () => tf.depthwiseConv2d(a, s.kernel, s.stride, pad).add(s.bias),
        Sigmoid: () => a.sigmoid(), Add: () => a.add(b), Concat: () => tf.concat(s.ins.map((n) => v[n]), 3), Leaky: () => a.leakyRelu(s.size),
        Pool2: () => tf.maxPool(tf.pad(a, pad, -1000), s.size, 2, 'valid'), Bilinear: () => tf.image.resizeBilinear(a, [a.shape[1] * 2, a.shape[2] * 2], false, true),
        Slice: () => tf.slice(a, [0, 0, 0, s.size], [-1, -1, -1, s.pad! < 0 ? -1 : s.pad! - s.size]),
        Shuffle: () => { const c = a.shape[3] / 2; return tf.stack([tf.slice(a, [0, 0, 0, 0], [-1, -1, -1, c]), tf.slice(a, [0, 0, 0, c], [-1, -1, -1, c])], 4).reshape(a.shape) },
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
// For each spot on four grids: one score for each thing it knows, then how far away each side is, as a spread over 0 to 7 steps.
export function decode(size: number, arrays: ArrayLike<number>[], least: number[]): Found[] {
  const found: Found[] = [], things = least.length, per = things + 32
  ;[8, 16, 32, 64].forEach((stride, k) => {
    const n = Math.ceil(size / stride), d = arrays[k]
    for (let gy = 0; gy < n; gy++) for (let gx = 0; gx < n; gx++) {
      const o = (gy * n + gx) * per
      let cls = 0
      for (let c = 1; c < things; c++) if (d[o + c] > d[o + cls]) cls = c
      const score = d[o + cls]
      if (score < least[cls]) continue
      const [left, up, right, down] = [0, 1, 2, 3].map((side) => {
        const at = o + things + side * 8
        let top = -Infinity, sum = 0, mean = 0
        for (let i = 0; i < 8; i++) top = Math.max(top, d[at + i])
        for (let i = 0; i < 8; i++) { const e = Math.exp(d[at + i] - top); sum += e; mean += i * e }
        return (mean / sum) * stride
      })
      found.push({ cls, score, box: [gx * stride - left, gy * stride - up, gx * stride + right, gy * stride + down] })
    }
  })
  const kept: Found[] = []
  for (const f of found.sort((a, b) => b.score - a.score)) if (kept.length < 30 && kept.every((k) => overlap(k.box, f.box) < 0.5)) kept.push(f)
  return kept
}
// The color of 36 patches inside a box, with the overall brightness taken out so a cloud or a lamp changes little.
export function pattern(px: ArrayLike<number>, w: number, h: number, [x0, y0, x1, y1]: number[]): number[] {
  const out: number[] = []
  for (let gy = 0; gy < 6; gy++) for (let gx = 0; gx < 6; gx++) {
    const sum = [0, 0, 0]
    for (let k = 0; k < 16; k++) {
      const x = Math.min(w - 1, Math.max(0, Math.round(x0 + ((x1 - x0) * (gx + ((k % 4) + 0.5) / 4)) / 6))), y = Math.min(h - 1, Math.max(0, Math.round(y0 + ((y1 - y0) * (gy + ((k >> 2) + 0.5) / 4)) / 6)))
      for (let c = 0; c < 3; c++) sum[c] += px[(y * w + x) * 4 + c] / 16
    }
    out.push(...sum)
  }
  const mean = out.reduce((a, b) => a + b, 0) / out.length
  return out.map((v) => v - mean)
}
export const differ = (a: number[], b: number[]) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length
export async function look(net: Net, source: CanvasImageSource, w: number, h: number, small: HTMLCanvasElement): Promise<{ found: Found[]; light: number; flat: boolean }> {
  const scale = net.size / Math.max(w, h), pen = small.getContext('2d', { willReadFrequently: true })!
  small.width = small.height = net.size
  pen.fillStyle = 'rgb(114,114,114)'; pen.fillRect(0, 0, net.size, net.size)
  const [sw, sh] = [Math.round(w * scale), Math.round(h * scale)]
  pen.drawImage(source, 0, 0, sw, sh)
  const px = pen.getImageData(0, 0, sw, sh).data
  let light = 0
  for (let i = 0; i < px.length; i += 400) light += px[i] + px[i + 1] + px[i + 2]
  light /= (px.length / 400) * 3
  // A lens that something leans on sees almost one even tone.
  let spread = 0
  for (let i = 0; i < px.length; i += 400) spread += Math.abs((px[i] + px[i + 1] + px[i + 2]) / 3 - light)
  const flat = spread / (px.length / 400) < 3
  const x = net.tf.tidy(() => net.tf.browser.fromPixels(small).toFloat().reverse(2)), out = run(net, x)
  x.dispose()
  const arrays = await Promise.all(out.map((t) => t.data()))
  out.forEach((t) => t.dispose())
  return { found: decode(net.size, arrays, net.least).map((f) => ({ ...f, look: pattern(px, sw, sh, f.box), box: f.box.map((v) => v / scale) })), light, flat }
}

// An item is logged once, after three looks that overlap. Something that looks different on the same spot is a new item.
// A logged item is remembered for ten seconds, so a hand passing in front doesn't count it twice.
// Two that look the same on the same spot still count as one, and so does a pile the model marks as one thing.
// On seven test photos, the same mailer moved a little differed by up to 18, and two different ones by 19 to 57. That is a small sample.
const DIFFERENT = 24, REMEMBER = 10_000
// Its kind is whichever the model said most often, because one look can call a bag a mailer.
export type Spotted = Found & { kind: string }
export class Tracker {
  private tracks: { box: number[]; look?: number[]; seen: number; kinds: string[]; score: Record<string, number>; logged: boolean }[] = []
  see(found: Spotted[], now: number, patience = 1500): Spotted[] {
    this.tracks = this.tracks.filter((t) => now - t.seen < (t.logged && t.look ? Math.max(REMEMBER, patience) : patience))
    const free = new Set(this.tracks), fresh: Spotted[] = []
    for (const f of found) {
      let best = null, most = 0.3
      for (const t of free) { if (t.look && f.look && differ(t.look, f.look) > DIFFERENT) continue; const o = overlap(t.box, f.box); if (o > most) { best = t; most = o } }
      if (best) free.delete(best)
      else this.tracks.push(best = { box: f.box, seen: now, kinds: [], score: {}, logged: false })
      best.box = f.box; best.look = f.look; best.seen = now
      if (best.logged) continue
      best.kinds.push(f.kind); best.score[f.kind] = Math.max(best.score[f.kind] ?? 0, f.score)
      const times = best.kinds.filter((k) => k === f.kind).length
      if (best.kinds.length >= 3 && times * 2 > best.kinds.length) { best.logged = true; fresh.push({ ...f, score: best.score[f.kind] }) }
    }
    return fresh
  }
}
