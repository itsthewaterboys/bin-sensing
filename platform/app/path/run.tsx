'use client'
import Link from 'next/link'
import { useState } from 'react'
import { httpSender, Outbox, type ItemLine } from '@/device/outbox'
import { drop, watch, type Fell } from '@/device/scene'
import type { Totals } from '@/server/path'
import { settings } from '@/settings'
import { pathTotals, takeDevice } from '../actions'
import { num, pounds } from '../parts'

type Device = { id: string; code: string; name: string; place: 'bin' | 'chute' }
type Run = { device: Device; fell: Fell[]; held: number; sent: number; example: ItemLine | null; before: Totals; after: Totals }
const { words } = settings, HOW_MANY = 20
const count = (kinds: string[]) => Object.entries(kinds.reduce<Record<string, number>>((c, k) => ({ ...c, [k]: (c[k] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1])

export function Path({ devices, names }: { devices: Device[]; names: Record<string, string> }) {
  const [choice, setChoice] = useState((devices.find((d) => d.place === 'bin') ?? devices[0]).id), [cut, setCut] = useState(true), [busy, setBusy] = useState(false), [wrong, setWrong] = useState(''), [run, setRun] = useState<Run | null>(null)
  const go = async () => {
    setBusy(true); setWrong('')
    try {
      const device = devices.find((d) => d.id === choice)!, key = await takeDevice(device.id), first = await pathTotals(device.id)
      if (!key.secret || !first.totals) throw new Error(key.error ?? first.error)
      // The scene and the marks are made up. The tracker, the waiting list, the message and everything after are the real thing.
      const fell = watch(drop(HOW_MANY, device.place), device.place), lines = fell.flatMap((f) => (f.line ? [f.line] : []))
      let online = !cut
      const real = httpSender('/api/v1/items', key.secret), box = new Outbox(Outbox.empty(), () => {}, (b) => (online ? real(b) : Promise.reject(new Error('offline'))))
      box.on('clear')
      for (const l of lines) box.add(l)
      if (cut) await box.flush()
      const held = cut ? box.state.items.length : 0
      online = true
      const out = await box.flush()
      if (out !== 'sent') throw new Error(out === 'offline' ? 'The platform didn’t answer. Try again.' : 'The device was refused. Its key was replaced, or the building has left.')
      const last = await pathTotals(device.id)
      if (!last.totals) throw new Error(last.error)
      setRun({ device, fell, held, sent: lines.length - box.state.refused, example: lines[0] ?? null, before: first.totals, after: last.totals })
    } catch (e) { setWrong(e instanceof Error && e.message ? e.message : 'That didn’t work. Try again.') }
    setBusy(false)
  }
  return <div className="stackup">
    <section className="form narrow"><label>Simulated camera<select value={choice} onChange={(e) => setChoice(e.target.value)}>{devices.map((d) => <option key={d.id} value={d.id}>Building {d.code}, {d.place === 'bin' ? 'mailroom bin' : 'trash chute'}</option>)}</select></label>
      <label className="tick"><input type="checkbox" checked={cut} onChange={(e) => setCut(e.target.checked)} />Cut the connection while items fall</label>
      <button className="main" onClick={go} disabled={busy}>{busy ? 'Running' : `Drop ${HOW_MANY} items`}</button><p className="hint">Anything else using this simulated device stops, because it gets a new key.</p>
      {wrong && <p className="bad" role="alert">{wrong}</p>}</section>
    <div role="status">{run && <Steps run={run} names={names} />}</div>
  </div>
}

function Steps({ run: { device, fell, held, sent, example, before, after }, names }: { run: Run; names: Record<string, string> }) {
  const chute = device.place === 'chute', logged = fell.flatMap((f) => (f.line ? [f.line.kind] : [])), looks = fell.reduce((n, f) => n + f.looks, 0), marks = fell.reduce((n, f) => n + f.marks, 0)
  const say = (kinds: string[]) => count(kinds).map(([k, n]) => `${n} ${(names[k] ?? k).toLowerCase()}`).join(', ') || 'nothing', changed = after.forBuilding.filter((l) => !before.forBuilding.includes(l))
  const lead = after.lead - before.lead
  const steps: [string, string, React.ReactNode][] = [
    ['Dropped', num(fell.length), <>{say(fell.map((f) => f.kind))}. Made up, so here we know the truth.</>],
    ['Marked by the camera', num(marks), <>marks in {num(looks)} looks. {chute ? 'Things fall past in a few blurred looks. ' : ''}The marks are made up at the rate the model scored on photos, not in a real {chute ? 'chute' : 'bin'}.{chute && ' Nothing spots closed bags yet, so theirs is a placeholder.'}</>],
    ['Logged on the device', num(logged.length), <>{say(logged)}. An item needs three marks and is logged once. {fell.length - logged.length} {fell.length - logged.length === 1 ? 'was' : 'were'} missed.</>],
    ['Sent', num(sent), <>{held ? `${held} waited on the device until the connection came back. ` : ''}Each is one line of text, never a picture.{example && <details><summary>See one line</summary><pre className="sheet" tabIndex={0} aria-label="One line, as it was sent">{JSON.stringify(example, null, 2)}</pre></details>}</>],
    ['Stored by the platform', num(after.stored - before.stored), <>marked as simulated for good. <Link href={`/b/${device.code}/record`}>Open the record</Link></>],
    ['Added to the report', num(after.seen - before.seen), <>{lead} of them {lead === 1 ? words.one : words.many}. This month’s estimate {chute ? 'is at least' : 'is now'} {chute ? pounds([after.lb[0], after.lb[0]]) : pounds(after.lb)}, from {chute ? pounds([before.lb[0], before.lb[0]]) : pounds(before.lb)}. <Link href={`/b/${device.code}${chute ? '?place=chute' : ''}`}>Open the report</Link></>],
  ]
  return <><section><h2>What happened to them <span className="tag">simulated</span></h2><ol className="path">{steps.map(([name, n, text]) => <li key={name}><strong className="figure">{n}</strong><div><h3>{name}</h3><div>{text}</div></div></li>)}</ol></section>
    <section><h2>What the building receives</h2><p>These lines changed in its monthly file.</p><pre className="sheet" tabIndex={0} aria-label="Lines for the building">{changed.join('\n') || 'Nothing changed.'}</pre></section>
    <section><h2>What {after.hauler ?? 'a hauler'} receives</h2>{!after.forHauler ? <p>{after.hauler ? 'Nothing. This building has no camera on its mailroom bin.' : 'Nothing. This building has no hauler on file.'}</p> : <><p>{chute ? 'The same line as before. Nobody can set aside what goes down a chute, so it never counts toward a stop.' : 'One line for this building. The month is still open, so it can change.'}</p><pre className="sheet" tabIndex={0} aria-label="Line for the hauler">{after.forHauler}</pre></>}<p className="small muted">These are samples. Nothing is sent to anyone from here.</p></section></>
}
