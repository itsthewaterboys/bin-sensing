'use client'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { loadNet, loadTf, look, Tracker, type Net } from '@/device/detector'
import { httpSender, lineId, Outbox, wholeHour, type State } from '@/device/outbox'
import { settings } from '@/settings'
import { BIN, CHUTE, item, pick } from '@/device/simulated'
import { takeDevice } from '../actions'

export type Device = { id: string; code: string; name: string; place: 'bin' | 'chute'; simulated: boolean }
export type Kind = { key: string; name: string; mixed?: boolean }
const KEY = 'bin-device'
const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') } catch { return null } }

export function BrowserDevice({ devices, kinds }: { devices: Device[]; kinds: Kind[] }) {
  const [mine, setMine] = useState<{ id: string; key: string } | null>(null), [error, setError] = useState(''), [choice, setChoice] = useState(devices.find((d) => d.simulated)?.id ?? devices[0].id)
  useEffect(() => { setMine(read(KEY)) }, [])
  const device = devices.find((d) => d.id === mine?.id)
  if (mine && device) return <Running key={mine.key} device={device} secret={mine.key} kinds={kinds} stop={() => { localStorage.removeItem(KEY); setMine(null) }} />
  const chosen = devices.find((d) => d.id === choice)!
  return (
    <section className="narrow form"><label>Device<select value={choice} onChange={(e) => setChoice(e.target.value)}>{devices.map((d) => <option key={d.id} value={d.id}>Building {d.code}, {d.name}{d.simulated ? ', simulated' : ', real'}</option>)}</select></label>
      <p>{chosen.simulated ? 'You add items with buttons. Every one is marked as simulated.' : `This uses the camera. It logs ${settings.words.many} and plastic bags. It misses some ${settings.words.many} and can’t tell paper ones from plastic ones, so check it with a hand count.`} This browser gets a new key, so anything else using this device stops.</p>
      <button className="main" onClick={async () => { const r = await takeDevice(choice); if (r.secret) { const m = { id: choice, key: r.secret }; localStorage.setItem(KEY, JSON.stringify(m)); setMine(m) } else setError(r.error ?? 'That didn’t work. Try again.') }}>Start</button>
      {error && <p className="bad" role="alert">{error}</p>}</section>
  )
}

export function Running({ device, secret, kinds, stop, away }: { device: Device; secret: string; kinds: Kind[]; stop: () => void; away?: boolean }) {
  const [, redraw] = useState(0), [wifi, setWifi] = useState(true), [state, setState] = useState<'sent' | 'offline' | 'stopped'>('sent'), [last, setLast] = useState('')
  const online = useRef(true), box = useRef<Outbox | null>(null), view = useRef<'clear' | 'dark' | 'blocked' | null>(device.simulated ? 'clear' : null)
  const send = useCallback(async () => { if (box.current) { setState(await box.current.flush()); redraw((n) => n + 1) } }, [])
  useEffect(() => {
    const store = `bin-outbox-${device.id}`, real = httpSender('/api/v1/items', secret)
    const saved = read(store) as State | null
    box.current = new Outbox(saved && Array.isArray(saved.items) && Array.isArray(saved.health) ? saved : Outbox.empty(), (s) => { try { localStorage.setItem(store, JSON.stringify(s)) } catch {} }, (b) => (online.current ? real(b) : Promise.reject(new Error('offline'))))
    let seen = ''
    const beat = () => { const now = `${wholeHour()} ${view.current}`; if (view.current && now !== seen) { seen = now; box.current!.on(view.current) } void send() }
    beat()
    const t = setInterval(beat, 5000)
    return () => clearInterval(t)
  }, [device.id, secret, send])
  const drop = (kind: string, n = 1) => { for (let i = 0; i < n; i++) { const k = kind || pick(device.place === 'chute' ? CHUTE : BIN, Math.random); box.current!.add(item(k)); setLast(k) } void send(); redraw((x) => x + 1) }
  const spotted = useCallback((kind: string, score: number, share: number) => { box.current!.add({ id: lineId(), source: 'camera', hour: wholeHour(), kind, count: 1, confidence: Math.round(score * 100) / 100, size: share < 0.15 ? 'small' : share < 0.4 ? 'medium' : 'large', model: settings.camera.model }); setLast(kind); void send() }, [send])
  const waiting = box.current?.waiting ?? 0, items = box.current?.state.items.length ?? 0
  return (
    <>
      <section><h2>Building {device.code}, {device.name} {device.simulated && <span className="tag">simulated</span>}</h2>
        <div className="facts"><div><p className="big" data-testid="waiting">{items}</p><p>{items === 1 ? 'item' : 'items'} waiting to be sent</p></div>
          <div role="status"><p><strong>{state === 'stopped' ? 'Refused. The key was replaced, or the building has left.' : !wifi || state === 'offline' ? 'No connection. Items wait here.' : waiting ? 'Sending' : 'Everything has been sent.'}</strong></p>{last && <p className="muted">Last item: {kinds.find((k) => k.key === last)?.name ?? last}</p>}</div></div>
        <div className="row"><button onClick={() => { online.current = !wifi; setWifi(!wifi); if (!wifi) void send() }} aria-pressed={!wifi}>{wifi ? 'Cut the connection' : 'Bring the connection back'}</button><button onClick={stop}>Stop using this browser</button>{!away && <Link className="button" href={`/b/${device.code}/record`} target="_blank">Open the record</Link>}</div></section>
      {device.simulated ? <section><h2>Drop something in</h2><div className="drops">{kinds.filter((k) => !k.mixed).filter((k) => k.key !== 'closed_bag' || device.place === 'chute').map((k) => <button key={k.key} onClick={() => drop(k.key)}>{k.name}</button>)}<button className="main" onClick={() => drop('', 10)}>Ten mixed items</button></div></section>
        : <Camera kinds={kinds} spotted={spotted} seeing={(v) => { view.current = v }} />}
    </>
  )
}

function Camera({ kinds, spotted, seeing }: { kinds: Kind[]; spotted: (kind: string, score: number, share: number) => void; seeing: (v: 'clear' | 'dark' | 'blocked' | null) => void }) {
  const [on, setOn] = useState(false), [say, setSay] = useState('Pictures are looked at here and thrown away at once. They are never saved or sent.')
  const canvas = useRef<HTMLCanvasElement>(null), net = useRef<Net | null>(null), see = useRef(seeing)
  see.current = seeing
  useEffect(() => {
    if (!on) return
    let live = true, stream: MediaStream | null = null, wake: WakeLockSentinel | null = null
    const end = (why: string) => { if (live) { setSay(why); setOn(false) } }
    ;(async () => {
      try {
        setSay('Loading the model.')
        net.current ??= await loadNet('/model/model.json', await loadTf())
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } })
        if (!live) return stream.getTracks().forEach((t) => t.stop())
        stream.getVideoTracks()[0].onended = () => end('The camera stopped. Start it again to go on.')
        const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream; await v.play()
        try { wake = await navigator.wakeLock.request('screen') } catch {}
        setSay(wake ? 'On. Drop in one item at a time. The screen stays on.' : 'On. Set the screen lock to Never, or the camera stops with the screen.')
        const small = document.createElement('canvas'), tracker = new Tracker(), took: number[] = []
        let even = performance.now()
        while (live) {
          if (v.videoWidth && !document.hidden) {
            const [w, h] = [v.videoWidth, v.videoHeight], t0 = performance.now(), { found, light, flat } = await look(net.current, v, w, h, small)
            if (!live) break
            took.push(performance.now() - t0); if (took.length > 20) took.shift()
            if (!flat) even = performance.now()
            see.current(light < 12 ? 'dark' : performance.now() - even > 60_000 ? 'blocked' : 'clear') // one even tone for a whole minute
            const logged = (f: { cls: number }) => settings.camera.logs[net.current!.names[f.cls]] ?? null, items = found.flatMap((f) => { const kind = logged(f); return kind ? [{ ...f, kind }] : [] }), slow = [...took].sort((a, b) => a - b)[took.length >> 1]
            for (const f of tracker.see(items, performance.now(), Math.max(1500, 4 * slow))) spotted(f.kind, f.score, ((f.box[2] - f.box[0]) * (f.box[3] - f.box[1])) / (w * h))
            const c = canvas.current!, pen = c.getContext('2d')!; c.width = w; c.height = h; pen.drawImage(v, 0, 0); pen.lineWidth = w / 200; pen.font = `600 ${w / 40}px "Instrument Sans Variable",sans-serif`
            for (const f of found) { const kind = logged(f), what = kind ? kinds.find((k) => k.key === kind)?.name ?? kind : net.current.names[f.cls], label = kind ? `${what} ${Math.round(f.score * 100)}%` : `${what[0].toUpperCase()}${what.slice(1)}, not logged`; pen.strokeStyle = pen.fillStyle = kind ? '#0022ff' : '#0a0a0b'; pen.setLineDash(kind ? [] : [12, 8]); pen.strokeRect(f.box[0], f.box[1], f.box[2] - f.box[0], f.box[3] - f.box[1]); const y = Math.max(0, f.box[1]); pen.fillRect(Math.max(0, f.box[0]), y, pen.measureText(label).width + 16, w / 28); pen.fillStyle = '#fff'; pen.fillText(label, Math.max(0, f.box[0]) + 8, y + w / 38) }
          }
          await new Promise((r) => setTimeout(r, 15))
        }
      } catch (e) { console.error(e); end(e instanceof DOMException && e.name === 'NotFoundError' ? 'No camera was found on this device.' : 'The camera or the model isn’t available here. Open this page in Safari or Chrome and allow the camera.') }
    })()
    return () => { live = false; see.current(null); stream?.getTracks().forEach((t) => t.stop()); void wake?.release().catch(() => {}) }
  }, [on, spotted])
  return <section><h2>Camera</h2><div className="stagebox">{on && <canvas ref={canvas} role="img" aria-label="Live picture with spotted items outlined" />}{!on && <p>The camera is off</p>}</div><p role="status" style={{ marginTop: 12 }}>{say}</p><button className={on ? '' : 'main'} onClick={() => { if (on) setSay('The camera is off.'); setOn(!on) }}>{on ? 'Stop the camera' : 'Start the camera'}</button></section>
}
