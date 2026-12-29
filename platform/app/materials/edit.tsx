'use client'
import { useState } from 'react'
import type { Material, Size } from '@/settings'
import { changeMaterials } from '../actions'
import { Form } from '../ui'
const SIZES: Size[] = ['small', 'medium', 'large']
export function Materials({ start }: { start: Material[] }) {
  const [list, setList] = useState(start.map((m) => ({ ...m, text: Object.fromEntries(SIZES.map((s) => [s, m.grams[s].map(String)])) as Record<Size, string[]> })))
  const set = (i: number, change: object) => setList(list.map((m, k) => (k === i ? { ...m, ...change } : m)))
  const add = () => { const n = list.length + 1; setList([...list, { key: `material_${n}`, name: '', plural: '', lead: false, grams: start[0].grams, text: { small: ['', ''], medium: ['', ''], large: ['', ''] } }]) }
  const fixed = (key: string) => start.some((m) => m.key === key)
  const out = list.map(({ text, ...m }) => ({ ...m, grams: Object.fromEntries(SIZES.map((s) => [s, text[s].map(Number)])) }))
  return (
    <Form action={changeMaterials} button="Save as a new list"><input type="hidden" name="materials" value={JSON.stringify(out)} />
      {list.map((m, i) => <fieldset key={i} className="material"><legend>{m.name || 'New material'}</legend>
        <div className="grid"><label>Name for one<input value={m.name} onChange={(e) => set(i, { name: e.target.value, ...(fixed(m.key) ? {} : { key: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 30) }) })} required /></label><label>Name for many<input value={m.plural} onChange={(e) => set(i, { plural: e.target.value })} required /></label></div>
        <div className="grid">{SIZES.map((s) => <div key={s} className="grams"><span>{s[0].toUpperCase() + s.slice(1)}, grams</span><span className="row">{[0, 1].map((n) => <input key={n} inputMode="decimal" className="short" required value={m.text[s][n]} aria-label={`${m.name || 'New material'}, ${s}, ${n ? 'heaviest' : 'lightest'} in grams`} onChange={(e) => set(i, { text: { ...m.text, [s]: m.text[s].map((v, k) => (k === n ? e.target.value : v)) } })} />)}</span></div>)}</div>
        <p className="small muted">Devices send this as <code>{m.key || '…'}</code></p>
        <label className="tick"><input type="checkbox" checked={m.lead} onChange={(e) => set(i, { lead: e.target.checked })} />Counts toward a pickup</label><label className="tick"><input type="checkbox" checked={!!m.retired} onChange={(e) => set(i, { retired: e.target.checked })} />Retired</label></fieldset>)}
      <p><button type="button" onClick={add}>Add a material</button></p><label>Why it changed<input name="note" required maxLength={200} placeholder="Weighed ten of each on a kitchen scale" /></label></Form>
  )
}
