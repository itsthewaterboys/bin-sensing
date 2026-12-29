import Link from 'next/link'
import { listDevices } from '@/server/buildings'
import { getDb } from '@/server/db'
import { ago, Empty, num, Page, Sim } from '../parts'
import { needOperator } from '../session'
import { Live } from '../ui'
export const metadata = { title: 'Devices' }
export default async function Devices() {
  const list = (await listDevices(await getDb(), await needOperator())).filter((d) => !d.retired_at)
  return <Page title="Devices" lead="A camera sends a short line every hour, even when nothing is thrown out." side={<><Link className="button" href="/path">Follow items from camera to report</Link><Link className="button" href="/device">Use this browser as a device</Link></>}><Live />
    {!list.length ? <Empty>Add a building, then add its devices from Setup.</Empty> : <div className="scroll" tabIndex={0} role="region" aria-label="Devices"><table><thead><tr><th>Building</th><th>Device</th><th>Last heard from</th><th className="num">Waiting on device</th></tr></thead><tbody>{list.map((d) => <tr key={d.id}><td><Link href={`/b/${d.code}/setup`}>Building {d.code}</Link></td><td>{d.name} <Sim on={d.simulated} /></td><td>{ago(d.last_seen_at)}{d.quiet && <strong className="bad"> Quiet for a day</strong>}</td><td className="num">{num(d.waiting)}</td></tr>)}</tbody></table></div>}</Page>
}
