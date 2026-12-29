import Link from 'next/link'
import { settings } from '@/settings'
import { listDevices, recentLines, SHOW } from '@/server/buildings'
import { getReport } from '@/server/report'
import { monthBefore, monthOf } from '@/server/time'
import { hidden } from '@/server/checks'
import { ALWAYS, materialSet } from '@/server/materials'
import { may } from '@/server/rules'
import { notFound } from 'next/navigation'
import { ago, Empty, num, Page, percent, Sim, Switch, when } from '../../../parts'
import { needBuilding } from '../../../session'
import { Live } from '../../../ui'

export const metadata = { title: 'Record' }
export default async function Record({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ show?: string }> }) {
  const { viewer, db, b } = await needBuilding((await params).code)
  if (!may(viewer, 'see lines', b) || b.withdrawn_at) notFound()
  if (await hidden(db, viewer, b)) return <Page title="Record"><Live code={b.code} /><div className="notice"><strong>Hidden during the hand count.</strong> It comes back when two people have counted. <Link href={`/b/${b.code}/count`}>Go to the hand count</Link></div></Page>
  const asked = (await searchParams).show, show = SHOW.find((k) => k === asked) ?? 'all', now = new Date(), month = monthOf(now, b.timezone)
  const checks = [...(await getReport(db, b, month, now)).report.checks, ...(await getReport(db, b, monthBefore(month), now)).report.checks], last = checks.sort((x, y) => y.to - x.to)[0]
  const [lines, devices, { materials }] = [await recentLines(db, viewer, b, 40, show), (await listDevices(db, viewer, b)).filter((d) => !d.retired_at), await materialSet(db)]
  const even = lines.every((l) => l.simulated === lines[0].simulated) // if every line is the same, one mark at the top says it
  const names: Record<string, string> = { ...ALWAYS, ...Object.fromEntries(materials.map((m) => [m.key, m.name])) }
  return (
    <Page title="Record" lead={`Everything the platform keeps about an item at Building ${b.code}. There is no picture, name or apartment to look up.`}>
      <Live code={b.code} />
      <ul className="devices">{devices.map((d) => <li key={d.id}><strong>{d.name}</strong> <Sim on={d.simulated} /><span className={d.quiet ? 'bad block' : 'muted block'}>{d.last_seen_at ? `Last heard from ${ago(d.last_seen_at)}` : 'Not heard from yet'}{d.waiting > 0 && `, ${num(d.waiting)} lines still on the device`}{d.quiet && '. Check that it is on and connected.'}</span></li>)}</ul>
      <div className="split"><div className="stackup">
      <Switch label="Which items" at={show} options={[['all', 'All', '?'], ['bin', 'Mailroom bin', '?show=bin'], ['chute', 'Trash chute', '?show=chute'], ['unsure', 'Unsure', '?show=unsure']].map(([k, n, q]) => [k, n, `/b/${b.code}/record${q === '?' ? '' : q}`])} />
      {!lines.length ? <Empty>{show === 'all' ? 'Nothing has been logged yet.' : 'Nothing like that has been logged in the last 90 days.'}</Empty> :
        <div className="scroll" tabIndex={0} role="region" aria-label="Newest items"><table className="lines"><thead><tr><th>Item {even && <Sim on={lines[0].simulated} />}</th><th>Hour</th><th>Where</th><th>Size</th><th className="num">How sure</th><th>Model</th></tr></thead>
          <tbody>{lines.map((l) => <tr key={l.id} className={l.simulated ? 'sim' : 'real'}><td><span className="mark" />{names[l.kind] ?? l.kind}{l.count > 1 && ` ×${l.count}`} {!even && <Sim on={l.simulated} />}</td><td>{when(l.hour, b.timezone)}{l.late && <span className="muted">, arrived late</span>}</td><td>{l.place === 'bin' ? 'Bin' : 'Chute'}</td><td>{l.size}</td><td className="num">{Math.round(l.confidence * 100)}%</td><td className="muted">{l.model}</td></tr>)}</tbody></table></div>}
      <p className="small muted">{lines.length > 0 && `The newest ${lines.length} lines. `} The minute is never kept, only the hour. Lines are deleted after {settings.rules.keepLinesDays} days, and the monthly totals stay.</p></div>
        <aside className="panel"><h2>Checked by hand</h2>{last ? <><div className="result"><p className="figure">{last.off === null ? 'No items' : last.off === 0 ? 'Exact' : `${percent(last.off)} ${last.cameraLead < last.handLead ? 'under' : 'over'}`}</p><p>Two people counted {num(last.handLead)} {settings.words.many}. The camera counted {num(last.cameraLead)}. <Sim on={last.simulated} /></p></div>
          <p className="small muted">The bag from {when(last.from, b.timezone)} to {when(last.to, b.timezone)}.</p></> : <p>Nobody has counted a bag in the last two months, so we don’t know how far off the camera is.</p>}
          <p>No picture is kept, so a single line can’t be corrected later. Counting one bag by hand each month shows how much to trust the rest.</p><Link className="button" href={`/b/${b.code}/count`}>{last ? 'Open the hand count' : 'Go to the hand count'}</Link></aside></div>
    </Page>
  )
}
