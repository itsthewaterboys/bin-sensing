'use client'
import { useRouter } from 'next/navigation'
import { useActionState, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Reply } from './actions'

type Action = (before: Reply, form: FormData) => Promise<Reply>
export function Form({ action, children, button, kind = 'main', once, className, label }: { action: Action; children?: ReactNode; button: string; kind?: 'main' | 'plain' | 'danger' | 'link'; once?: boolean; className?: string; label?: string }) {
  const [reply, run, busy] = useActionState(action, {})
  // A code made on this page. Pressing twice, or sending again after a lost reply, still counts once.
  const [id, setId] = useState('')
  useEffect(() => { if (once && (!id || reply.ok)) setId(crypto.randomUUID()) }, [reply.at]) // eslint-disable-line
  return (
    <form action={run} className={`form ${className ?? ''}`}>
      {once && <input type="hidden" name="id" value={id} />}
      {children}
      <button className={kind} disabled={busy || (once && !id)} aria-label={label}>{busy ? 'Saving' : button}</button>
      <div role="status" className="reply">
        {reply.error && <p className="bad">{reply.error}</p>}
        {reply.ok && <p>{reply.ok}</p>}
        {reply.secret && <Secret value={reply.secret} />}
      </div>
    </form>
  )
}
// The one-page version for looking around has no address of its own and can't print.
const PREVIEW = process.env.NEXT_PUBLIC_PREVIEW === '1'
function Secret({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  if (PREVIEW && value.startsWith('/')) return <p className="muted">A one-time link would appear here. It needs the hosted platform, so this sample leaves it out.</p>
  const full = value.startsWith('/') && typeof location !== 'undefined' ? location.origin + value : value
  return (
    <><div className="secret"><code>{full}</code>
      <button type="button" onClick={() => navigator.clipboard.writeText(full).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy'}</button></div>{!PREVIEW && value.startsWith('bin_') && <p className="small phonelink">Is the camera a phone? Open this on it, with nobody signed in: <code>{location.origin}/phone#{value}</code></p>}</>
  )
}
// Refreshes the page when something new has been recorded.
export function Live({ code }: { code?: string }) {
  const router = useRouter(), last = useRef<string | null>(null)
  useEffect(() => {
    let stop = false
    const look = async () => {
      if (!document.hidden) try {
        const r = await fetch(`/api/pulse${code ? `?code=${encodeURIComponent(code)}` : ''}`, { cache: 'no-store' })
        if (r.ok) { const now = await r.text(); if (last.current !== null && last.current !== now) router.refresh(); last.current = now }
      } catch {}
      if (!stop) timer = setTimeout(look, 3000)
    }
    let timer = setTimeout(look, 0)
    return () => { stop = true; clearTimeout(timer) }
  }, [code, router])
  return null
}
// Hands the receipt's words to whatever the person shares with. Nothing is sent from the platform itself.
export function Share({ title, text }: { title: string; text: string }) {
  const [state, set] = useState<'' | 'copied' | 'show'>('')
  const go = async () => {
    if (typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches) try { await navigator.share({ title, text }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
    try { await navigator.clipboard.writeText(text); set('copied') } catch { set('show') }
  }
  return <div className="share noprint"><button type="button" className="solid" onClick={() => void go()}>Share this receipt</button>
    <div role="status">{state === 'copied' && <p className="small">Copied. Paste it into a message.</p>}{state === 'show' && <label>Copy this<textarea readOnly rows={6} value={text} onFocus={(e) => e.target.select()} /></label>}</div></div>
}
export const Print = () => PREVIEW ? null : <button type="button" onClick={() => print()}>Print</button>

// When items go in, by hour of the day.
export function Hours({ busy, simulated }: { busy: number[]; simulated: boolean }) {
  const [at, setAt] = useState<number | null>(null), max = Math.max(1, ...busy), sum = busy.reduce((a, b) => a + b, 0)
  const clock = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? 'am' : 'pm'}`
  // The three hours in a row that take in the most.
  const best = busy.map((_, h) => [0, 1, 2].reduce((n, k) => n + busy[(h + k) % 24], 0)), from = best.indexOf(Math.max(...best))
  return <div className="days">
    <p className="readout small">{at !== null ? `${clock(at)} to ${clock(at + 1)}: ${busy[at]} items` : sum ? `Busiest from ${clock(from)} to ${clock(from + 3)}, with ${Math.round((best[from] / sum) * 100)}% of everything. Point at an hour to read it.` : 'Nothing logged yet.'}</p>
    <div className="plot short-plot" role="img" aria-label="Items by hour of the day. The same numbers are in the table below." onMouseLeave={() => setAt(null)}>{busy.map((n, h) => <div key={h} className={`col${at === h ? ' on' : ''}`} onMouseEnter={() => setAt(h)} onClick={() => setAt(h)}><span className={simulated ? 'bar sim' : 'bar'} style={{ height: `${(n / max) * 100}%` }} /></div>)}</div>
    <div className="axis small muted"><span>Midnight</span><span>Noon</span><span>11 pm</span></div>
    <details><summary>Hour by hour, as a table</summary><table><thead><tr><th>Hour</th><th className="num">Items</th></tr></thead><tbody>{busy.map((n, h) => <tr key={h}><td>{clock(h)}</td><td className="num">{n}</td></tr>)}</tbody></table></details>
  </div>
}
export type Day = { day: string; label: string; n: number; missing: number }
export function Days({ days, simulated, word }: { days: Day[]; simulated: boolean; word: string }) {
  const [at, setAt] = useState<number | null>(null)
  const max = Math.max(1, ...days.map((d) => d.n)), top = days.find((d) => d.n === max)
  const d = at === null ? null : days[at]
  const say = (x: Day) => `${x.label}: ${x.n} ${word}${x.missing ? `, no clear view for ${x.missing} hours` : ''}`
  return (
    <div className="days">
      <p className="readout small">{d ? say(d) : `${top ? `Most in a day: ${max}, on ${top.label}` : `No ${word} yet`}. Point at a day to read it.`}</p>
      <div className="plot" role="img" aria-label={`${word} per day. The same numbers are in the table below.`} onMouseLeave={() => setAt(null)}>
        {days.map((x, i) => (
          <div key={x.day} className={`col${at === i ? ' on' : ''}`} onMouseEnter={() => setAt(i)} onClick={() => setAt(i)}>
            {x.missing >= 12 && <span className="off" />}
            <span className={simulated ? 'bar sim' : 'bar'} style={{ height: `${(x.n / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="axis small muted"><span>{days[0]?.label}</span>{days.some((x) => x.missing >= 12) && <span className="offkey"><i /> no clear view for 12 hours or more</span>}<span>{days.at(-1)?.label}</span></div>
      <details><summary>Day by day, as a table</summary>
        <table><thead><tr><th>Day</th><th className="num">{word[0].toUpperCase() + word.slice(1)}</th><th className="num">Hours without a clear view</th></tr></thead>
          <tbody>{days.map((x) => <tr key={x.day}><td>{x.label}</td><td className="num">{x.n}</td><td className="num">{x.missing}</td></tr>)}</tbody></table></details>
    </div>
  )
}
export function MonthPick({ months, value, keep = '' }: { months: { month: string; label: string }[]; value: string; keep?: string }) {
  const router = useRouter()
  return <label className="pickmonth">Month <select value={value} onChange={(e) => router.push(`?${keep}month=${e.target.value}`)}>{months.map((m) => <option key={m.month} value={m.month}>{m.label}</option>)}</select></label>
}
export function JoinCode() {
  const [code, set] = useState('')
  useEffect(() => { set(location.hash.slice(1)); history.replaceState(null, '', location.pathname) }, [])
  return <input type="hidden" name="invite" value={code} />
}
