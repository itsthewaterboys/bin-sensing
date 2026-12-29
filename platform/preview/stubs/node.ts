// Stands in for the parts of Node that the server code uses.
import { sha256 } from '@noble/hashes/sha2.js'
import { scryptAsync } from '@noble/hashes/scrypt.js'
declare const __CHANGELOG__: string

class Bytes extends Uint8Array {
  toString(as?: string) {
    if (as === 'hex') return Array.from(this, (b) => b.toString(16).padStart(2, '0')).join('')
    return btoa(String.fromCharCode(...this)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
  }
  static read(text: string) { return Bytes.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c: string) => c.charCodeAt(0)) as Bytes }
}
;(globalThis as any).Buffer ??= { from: (text: string) => Bytes.read(text) }

export const createHash = (_: string) => {
  let text = ''
  const it = { update: (t: string) => { text += t; return it }, digest: (as: string) => new Bytes(sha256(new TextEncoder().encode(text))).toString(as) }
  return it
}
export const randomBytes = (n: number) => crypto.getRandomValues(new Bytes(n))
export const timingSafeEqual = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i])
export const scrypt = async (p: string, s: Uint8Array, n: number, o: { N: number; r: number; p: number }) => new Bytes(await scryptAsync(p, s, { N: o.N, r: o.r, p: o.p, dkLen: n }))
export const promisify = (f: unknown) => f
export const readFileSync = () => __CHANGELOG__
export const readdirSync = () => []
export const mkdirSync = () => {}
export default { join: (...p: string[]) => p.join('/') }
