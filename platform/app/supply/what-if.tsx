'use client'
import { useState } from 'react'
import { pounds, RangeBar, Sim } from '../parts'

type Kind = { name: string; share: number; grams: [number, number]; price: [number, number] | null }
type Supply = { setAside: number; mostBuildings: number; mostEach: number; priceNote: string }
const LB = 453.59237
const dollars = (n: number) => (n < 1 ? 'under $1' : `$${Math.round(n).toLocaleString('en-US')}`)
export function WhatIf({ kinds, buildings, each, supply, word, simulated }: { kinds: Kind[]; buildings: number; each: number; supply: Supply; word: string; simulated: boolean }) {
  const [n, setN] = useState(Math.min(buildings, supply.mostBuildings)), [m, setM] = useState(Math.min(each, supply.mostEach)), [aside, setAside] = useState(supply.setAside)
  const bars = kinds.map((k) => { const items = n * m * k.share * (aside / 100); return { ...k, lb: [(items * k.grams[0]) / LB, (items * k.grams[1]) / LB] as [number, number] } })
  const top = Math.max(1, ...bars.map((b) => b.lb[1])), step = 10 ** Math.floor(Math.log10(top)), scale = Math.ceil(top / step) * step
  const priced = bars.filter((b) => b.price), low = priced.reduce((s, b) => s + b.lb[0] * b.price![0], 0), high = priced.reduce((s, b) => s + b.lb[1] * b.price![1], 0)
  const slider = (id: string, name: string, value: number, set: (n: number) => void, min: number, max: number, unit = '') => <label htmlFor={id} className="slider"><span>{name}<strong>{value.toLocaleString('en-US')}{unit}</strong></span><input id={id} type="range" min={min} max={max} value={value} onChange={(e) => set(+e.target.value)} /></label>
  return <div className="stackup">
    <div className="grid">{slider('buildings', 'Buildings taking part', n, setN, 1, supply.mostBuildings)}{slider('each', `${word[0].toUpperCase() + word.slice(1)} a building sees each month`, m, setM, 10, supply.mostEach)}{slider('aside', 'Share that staff set aside', aside, setAside, 5, 100, '%')}</div>
    <section><h2>Supply each month <Sim on={simulated} /></h2><ul className="weights" aria-live="polite">{bars.map((b) => <li key={b.name}><span>{b.name}</span><RangeBar lb={b.lb} max={scale} simulated /><strong>{pounds(b.lb)}</strong></li>)}</ul>
      <p className="small muted">Each bar runs from the low to the high estimate, on a scale to {scale.toLocaleString('en-US')} lb. This is a what-if and not a forecast. The share set aside is a guess, and the split between kinds follows the month above.</p></section>
    {priced.length > 0 && <section className="result"><p className="figure">{high < 1 ? 'Under $1' : low < 1 ? `Up to ${dollars(high)}` : `${dollars(low)} to ${dollars(high)}`} a month</p><p>What the {priced.map((b) => b.name.toLowerCase()).join(' and ')} would sell for, at {supply.priceNote}. The case for collecting them has to rest on something other than bale value.</p></section>}
  </div>
}
