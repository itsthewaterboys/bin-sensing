import Link from 'next/link'
import { settings } from '@/settings'
import { listDevices, recentLines } from '@/server/buildings'
import { hidden } from '@/server/checks'
import { ALWAYS, materialSet } from '@/server/materials'
import { may } from '@/server/rules'
import { notFound } from 'next/navigation'
import { ago, Empty, num, Page, Sim, when } from '../../../parts'
import { needBuilding } from '../../../session'
import { Live } from '../../../ui'

export const metadata = { title: 'Record' }
export default async function Record({ params }: { params: Promise<{ code: string }> }) {
  const { viewer, db, b } = await needBuilding((await params).code)
  if (!may(viewer, 'see lines', b) || b.withdrawn_at) notFound()
  if (await hidden(db, viewer, b)) return <Page title="Record"><Live code={b.code} /><div className="notice"><strong>Hidden during the hand count.</strong> It comes back when two people have counted. <Link href={`/b/${b.code}/count`}>Go to the hand count</Link></div></Page>
  const [lines, devices, { materials }] = [await recentLines(db, viewer, b), (await listDevices(db, viewer, b)).filter((d) => !d.retired_at), await materialSet(db)]
  const names: Record<string, string> = { ...ALWAYS, ...Object.fromEntries(materials.map((m) => [m.key, m.name])) }
  return (
    <Page title="Record" lead={`Everything the platform keeps about an item at Building ${b.code}. There is no picture, name or apartment to look up.`}>
      <Live code={b.code} />
      <ul className="devices">{devices.map((d) => <li key={d.id}><strong>{d.name}</strong> <Sim on={d.simulated} /><span className={d.quiet ? 'bad block' : 'muted block'}>{d.last_seen_at ? `Last heard from ${ago(d.last_seen_at)}` : 'Not heard from yet'}{d.waiting > 0 && `, ${num(d.waiting)} lines still on the device`}{d.quiet && '. Check that it is on and connected.'}</span></li>)}</ul>
      {!lines.length ? <Empty>Nothing has been logged yet.</Empty> :
        <div className="scroll" tabIndex={0} role="region" aria-label="Newest items"><table className="lines"><thead><tr><th>Item</th><th>Hour</th><th>Where</th><th>Size</th><th className="num">How sure</th><th>Model</th></tr></thead>
          <tbody>{lines.map((l) => <tr key={l.id} className={l.simulated ? 'sim' : 'real'}><td><span className="mark" />{names[l.kind] ?? l.kind}{l.count > 1 && ` ×${l.count}`} <Sim on={l.simulated} /></td><td>{when(l.hour, b.timezone)}{l.late && <span className="muted">, arrived late</span>}</td><td>{l.place === 'bin' ? 'Bin' : 'Chute'}</td><td>{l.size}</td><td className="num">{Math.round(l.confidence * 100)}%</td><td className="muted">{l.model}</td></tr>)}</tbody></table></div>}
      <p className="small muted">The newest {lines.length} lines. The minute is never kept, only the hour. Lines are deleted after {settings.rules.keepLinesDays} days, and the monthly totals stay.</p>
    </Page>
  )
}
