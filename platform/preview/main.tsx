import { createRoot } from 'react-dom/client'
import { Component, StrictMode, useEffect, useState, type ReactNode } from 'react'
import { PGlite } from '@electric-sql/pglite'
import { settings } from '../settings'
import { around, type Db } from '../server/db'
import { startSession } from '../server/people'
import { keepSession } from '../app/session'
import { Go, Missing, place } from './stubs/navigation'
import * as items from '../app/api/v1/items/route'
import * as pulse from '../app/api/pulse/route'
import * as files from '../app/api/files/[which]/route'
import Layout from '../app/layout'
import BuildingLayout from '../app/b/[code]/layout'
import NotFound from '../app/not-found'
import Home from '../app/page'
import SignIn from '../app/sign-in/page'
import Setup from '../app/setup/page'
import Join from '../app/join/page'
import Buildings from '../app/buildings/page'
import New from '../app/new/page'
import Devices from '../app/devices/page'
import Device from '../app/device/page'
import Path from '../app/path/page'
import People from '../app/people/page'
import Haulers from '../app/haulers/page'
import Materials from '../app/materials/page'
import Supply from '../app/supply/page'
import Stops from '../app/stops/page'
import WhatsNew from '../app/whats-new/page'
import Report from '../app/b/[code]/page'
import Record from '../app/b/[code]/record/page'
import Count from '../app/b/[code]/count/page'
import Pickups from '../app/b/[code]/pickups/page'
import BuildingSetup from '../app/b/[code]/setup/page'

type PageOf = (p: any) => any
const PAGES: Record<string, PageOf> = { '': Home, 'sign-in': SignIn, setup: Setup, join: Join, buildings: Buildings, new: New, devices: Devices, device: Device, path: Path, people: People, haulers: Haulers, materials: Materials, supply: Supply, stops: Stops, 'whats-new': WhatsNew }
const INSIDE: Record<string, PageOf> = { '': Report, record: Record, count: Count, pickups: Pickups, setup: BuildingSetup }

// ---- Getting ready
const say = (text: string, share: number) => { document.getElementById('say')!.textContent = text; document.getElementById('bar')!.style.width = `${share * 100}%` }
async function unpack(name: string, share: (got: number) => void): Promise<Uint8Array> {
  const r = await fetch(`./parts/${name}.json`)
  if (!r.ok || !r.body) throw new Error(`${name} did not load (${r.status})`)
  const reader = r.body.getReader(), chunks: Uint8Array[] = []
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); share(value.length) }
  const { gz } = JSON.parse(await new Blob(chunks as BlobPart[]).text()) as { gz: string }
  const packed = Uint8Array.from(atob(gz), (c) => c.charCodeAt(0))
  return new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
type Sample = { at: number; schema: string[]; tables: { name: string; rows: unknown[] }[]; bytes: number }
declare const __BYTES__: number
async function start(): Promise<{ db: Db; at: number }> {
  let got = 0
  const more = (n: number) => { got += n; say('Loading the platform', Math.min(0.8, (got / __BYTES__) * 0.8)) }
  const [main, first, disk, sample] = await Promise.all(['pglite', 'initdb', 'disk', 'sample'].map((n) => unpack(n, more)))
  const { at, schema, tables } = JSON.parse(new TextDecoder().decode(sample)) as Sample
  // The page's clock starts when the sample was made, so every camera has just been heard from.
  const Real = Date, gap = at - Real.now()
  const Shifted: any = function (this: unknown, ...a: any[]) { return new.target ? (a.length ? new (Real as any)(...a) : new Real(Real.now() + gap)) : new Real(Real.now() + gap).toString() }
  Shifted.prototype = Real.prototype; Shifted.now = () => Real.now() + gap; Shifted.parse = Real.parse; Shifted.UTC = Real.UTC
  globalThis.Date = Shifted
  say('Starting the database', 0.85)
  const lite = await PGlite.create({ pgliteWasmModule: await WebAssembly.compile(main as BufferSource), initdbWasmModule: await WebAssembly.compile(first as BufferSource), fsBundle: new Blob([disk as BlobPart]), relaxedDurability: true })
  const db = around(lite)
  for (const s of schema) await db.q(s)
  say('Adding the made-up buildings', 0.95)
  await db.tx(async (t) => {
    for (const { name, rows } of tables) for (let i = 0; i < rows.length; i += 4000) await t.q(`insert into ${name} overriding system value select * from jsonb_populate_recordset(null::${name}, $1::jsonb)`, [JSON.stringify(rows.slice(i, i + 4000))])
    for (const n of ['material_sets', 'changes']) await t.q(`select setval(pg_get_serial_sequence('${n}', 'id'), (select max(id) from ${n}))`)
  })
  return { db, at }
}

// Nothing outlives a reload, so a device's key and waiting items stay in memory too.
const kept = new Map<string, string>()
Object.defineProperty(window, 'localStorage', { value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) }, removeItem: (k: string) => { kept.delete(k) } } })

// ---- The addresses the app calls
type Fake = { url: string; headers: Headers; body: AsyncIterable<Uint8Array> }
const ask = (url: string, init: RequestInit = {}): Fake => ({ url: `http://sample${url}`, headers: new Headers(init.headers), body: (async function* () { if (init.body) yield new TextEncoder().encode(String(init.body)) })() })
const outside = globalThis.fetch.bind(globalThis)
globalThis.fetch = async (to, init) => {
  if (typeof to !== 'string' || !to.startsWith('/')) return outside(to, init)
  if (to.startsWith('/api/v1/items')) return items.POST(ask(to, init) as unknown as Request)
  if (to.startsWith('/api/pulse')) return pulse.GET(ask(to) as unknown as Request)
  return new Response(null, { status: 404 })
}
async function save(href: string) {
  const which = href.split('?')[0].split('/').pop()!
  const r = await files.GET(ask(href) as unknown as Request, { params: Promise.resolve({ which }) }), text = await r.text()
  if (!r.ok) return { title: 'No file', text }
  const filename = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'sample.csv'
  try {
    const downloads = await (window as any).claude?.use?.('downloads')
    if (downloads) { await downloads.save({ filename, data: text }); return null }
  } catch {}
  return { title: filename, text: text.replace(/^\uFEFF/, '') }
}

// ---- Drawing a page
async function draw(url: string): Promise<{ url: string; page: ReactNode; frame: (c: ReactNode) => Promise<any> }> {
  for (let hops = 0; hops < 6; hops++) {
    place.url = url
    const [path, query = ''] = url.split('?'), parts = path.split('/').filter(Boolean), searchParams = Promise.resolve(Object.fromEntries(new URLSearchParams(query)))
    try {
      let page: ReactNode
      if (parts[0] === 'b') {
        const params = Promise.resolve({ code: parts[1] ?? '' }), One = INSIDE[parts[2] ?? '']
        if (!One) throw new Missing()
        page = await BuildingLayout({ params, children: await One({ params, searchParams }) })
      } else {
        const One = PAGES[parts[0] ?? '']
        if (!One || parts.length > 1) throw new Missing()
        page = await One({ searchParams })
      }
      return { url, page, frame: (children) => Layout({ children }) }
    } catch (e) {
      if (e instanceof Go) { url = e.to; continue }
      if (e instanceof Missing || (e as Error)?.name === 'NotFound') return { url, page: <NotFound />, frame: (children) => Layout({ children }) }
      throw e
    }
  }
  throw new Error('Too many redirects')
}
const toHash = (url: string) => url.split('?')[0].slice(1).replaceAll('/', '-') || 'home'
const fromHash = (hash: string) => { const h = hash.replace(/^#/, ''); return !h || h === 'home' ? '/' : /^b-/.test(h) ? '/' + h.replace(/^b-/, 'b/').replace(/-(record|count|pickups|setup)$/, '/$1') : `/${h}` }

type Who = { id: string; label: string }
function App({ db, people }: { db: Db; people: Who[] }) {
  const [shown, show] = useState<{ url: string; html: ReactNode; n: number } | null>(null), [wrong, setWrong] = useState(''), [file, setFile] = useState<{ title: string; text: string } | null>(null), [who, setWho] = useState(people[0].id)
  useEffect(() => {
    let turn = 0, months = ''
    const load = async (to: string, scroll: boolean, stay = false) => {
      const mine = ++turn
      try {
        const { url, page, frame } = await draw(to), whole = await frame(page)
        if (mine !== turn) return
        // The app's frame is a whole document. Only what is inside its body goes on this page.
        const body = whole.props.children.find((c: any) => c?.type === 'body')
        show((was) => ({ url, html: body.props.children, n: scroll && !stay ? (was?.n ?? 0) + 1 : was?.n ?? 0 })); setWrong('')
        months = url.split('?')[1] ?? ''
        if (location.hash.slice(1) !== toHash(url)) history[scroll ? 'pushState' : 'replaceState'](null, '', `#${toHash(url)}`)
        if (scroll) { if (!stay) scrollTo(0, 0); document.title = `${document.querySelector('h1')?.textContent ?? settings.name}` }
      } catch (e) { console.error(e); setWrong(e instanceof Error ? e.message : 'Unknown') }
    }
    place.go = (to, stay) => void load(to, true, stay)
    place.refresh = () => void load(place.url, false)
    const back = () => { const to = fromHash(location.hash); if (toHash(place.url) !== toHash(to)) void load(to + (months && to.startsWith('/b') ? `?${months}` : ''), true) }
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a'), to = a?.getAttribute('href')
      if (!to?.startsWith('/')) return
      e.preventDefault()
      if (to.startsWith('/api/files/')) void save(to).then(setFile)
      else place.go(to, a!.hasAttribute('data-stay'))
    }
    addEventListener('popstate', back); addEventListener('hashchange', back); document.addEventListener('click', click)
    void load(fromHash(location.hash), false)
    return () => { removeEventListener('popstate', back); removeEventListener('hashchange', back); document.removeEventListener('click', click) }
  }, [])
  const act = async (id: string) => { setWho(id); await keepSession(await startSession(db, id)); place.go('/') }
  return <>
    <div className="sample" role="region" aria-label="Sample data"><label>Sample data. See it as <select id="see-as" value={who} onChange={(e) => void act(e.target.value)}>{people.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label></div>
    {wrong && <div className="notice" role="alert">Something went wrong: {wrong}. <button onClick={() => place.go('/')}>Start again</button></div>}
    {shown && <div key={shown.n}>{shown.html}</div>}
    {file && <div className="filebox" role="dialog" aria-label={file.title}><div><h2>{file.title}</h2><pre tabIndex={0}>{file.text}</pre><button className="main" autoFocus onClick={() => setFile(null)}>Close</button></div></div>}
  </>
}
class Guard extends Component<{ children: ReactNode }, { bad: string }> {
  state = { bad: '' }
  static getDerivedStateFromError(e: Error) { return { bad: e.message } }
  render() { return this.state.bad ? <main><h1>Something went wrong</h1><p>{this.state.bad}</p><button className="main" onClick={() => location.reload()}>Reload</button></main> : this.props.children }
}

try {
  const { db } = await start()
  ;(globalThis as any).binDb = Promise.resolve(db)
  const people = await db.q<Who & { sign_in: string }>(`select id, label, sign_in from people where demo and (role <> 'staff' or sign_in in ('demo-staff-04', 'demo-porter-04', 'demo-staff-22')) order by role = 'operator' desc, role, sign_in`)
  await keepSession(await startSession(db, people[0].id))
  createRoot(document.getElementById('app')!).render(<Guard><App db={db} people={people} /></Guard>)
} catch (e) {
  console.error(e)
  document.getElementById('app')!.innerHTML = '<main><h1>This page could not start</h1><p>It runs a small database inside the browser. Try the newest Safari or Chrome, or a computer.</p></main>'
  document.querySelector('#app p')!.append(` (${e instanceof Error ? e.message : 'unknown'})`)
}
