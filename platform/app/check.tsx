import { settings } from '@/settings'
import type { CheckResult } from '@/server/estimate'
import type { Report } from '@/server/report'
import { num, percent, Sim, when } from './parts'

// The hand count beside the camera's count, including when the camera is wrong.
export function Check({ c, r }: { c: CheckResult & { from: number; to: number }; r: Pick<Report, 'timezone' | 'materials'> }) {
  const { words, rules } = settings, wrong = c.cameraLead < c.handLead ? 'under' : 'over'
  const name = (k: string) => (r.materials.find((m) => m.key === k)?.plural ?? k)
  const unnamed = Object.keys(c.camera).filter((k) => k !== 'unsure' && !(k in c.hand)) // kinds only a camera uses, when it can't tell which it saw
  const place = (k: string) => r.materials.findIndex((m) => m.key === k)
  const closer = c.off === null || c.guessOff === null ? null : c.off === c.guessOff ? 'just as close as' : c.off < c.guessOff ? 'closer than' : 'further off than'
  return (
    <div className="check"><p><strong>{c.off === null ? `Nobody found any ${words.many} in this bag, and the camera counted ${num(c.cameraLead)}.` : c.off === 0 ? 'The camera matched the hand count.' : `The camera counted ${percent(c.off)} ${wrong}.`}</strong> <Sim on={c.simulated} />{' '}
      {c.off !== null && (c.passes === null ? `With fewer than ${rules.enoughItems} ${words.many}, one bag is too few to judge it.` : c.passes ? `That is inside our ${percent(rules.passWithin)} limit.` : `That is outside our ${percent(rules.passWithin)} limit.`)}{closer && ` It was ${closer} the staff guess.`}</p>
      <table><thead><tr><th>Bag from {when(c.from, r.timezone)} to {when(c.to, r.timezone)}</th><th className="num">By hand</th><th className="num">Camera</th><th className="num">Staff guess</th></tr></thead>
        <tbody><tr className="lead"><td>All {words.many}</td><td className="num">{num(c.handLead)}</td><td className="num">{num(c.cameraLead)}</td><td className="num">{num(c.guess)}</td></tr>
          {[...Object.keys(c.hand), ...unnamed].sort((x, y) => place(x) - place(y)).map((k) => <tr key={k}><td>{name(k)}</td><td className="num">{k in c.hand ? num(c.hand[k]) : ''}</td><td className="num">{unnamed.length && r.materials.find((m) => m.key === k)?.lead && !c.camera[k] ? 'can’t tell' : num(c.camera[k] ?? 0)}</td><td /></tr>)}
          {(c.simulated || c.camera.unsure > 0) && <tr><td>Unsure</td><td /><td className="num">{num(c.camera.unsure ?? 0)}</td><td /></tr>}</tbody></table>
      <p className="small muted">The hand count is the average of two people.{unnamed.length > 0 && ` This camera can’t tell the kinds of ${words.one} apart, so only the total is compared.`}{Object.keys(c.over).length > 0 && Object.keys(c.under).length > 0 && ' The camera counted too many of one kind and too few of another. Those mistakes can cancel out in a total, so check each kind.'}</p></div>
  )
}
