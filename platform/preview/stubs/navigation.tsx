// Stands in for next/navigation, next/link, next/headers, next/cache and next/server in the one-page version.
import type { AnchorHTMLAttributes } from 'react'
export class Go extends Error { constructor(public to: string) { super(`go to ${to}`) } }
export class Missing extends Error {}
export const redirect = (to: string): never => { throw new Go(to) }
export const notFound = (): never => { throw new Missing('not found') }

export const place = { url: '/', go: (_to: string, _stay?: boolean) => {}, refresh: () => {} }
const router = { push: (to: string) => place.go(to.startsWith('?') ? place.url.split('?')[0] + to : to, true), refresh: () => place.refresh() }
export const useRouter = () => router
export const usePathname = () => place.url.split('?')[0]

export default function Link({ href, target: _t, scroll, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; scroll?: boolean }) { return <a href={href} data-stay={scroll === false || undefined} {...rest} /> }

const jar = new Map<string, string>()
export const cookies = async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k)! } : undefined), set: (k: string, v: string) => { jar.set(k, v) }, delete: (k: string) => { jar.delete(k) } })
export const headers = async () => new Headers()
export const revalidatePath = () => {}
export const after = (work: () => unknown) => { setTimeout(() => void work(), 0) }
