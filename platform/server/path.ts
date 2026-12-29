// Where one device's items have got to: stored, added up in the report, and written in the files that leave.
import type { Db } from './db'
import { haulerFile, reportFile } from './files'
import { getBuilding } from './buildings'
import { getReport } from './report'
import type { Range } from './estimate'
import { must, NotFound, type Viewer } from './rules'
import { monthOf } from './time'

export type Totals = { stored: number; seen: number; lead: number; lb: Range; forBuilding: string[]; forHauler: string | null; hauler: string | null }
export async function totals(db: Db, viewer: Viewer, deviceId: string, now = new Date()): Promise<Totals> {
  must(viewer, 'run')
  const [d] = await db.q<{ code: string; place: 'bin' | 'chute'; simulated: boolean }>(`select b.code, d.place, d.simulated from devices d join buildings b on b.id = d.building_id where d.id = $1 and d.type = 'camera' and d.retired_at is null`, [deviceId])
  if (!d) throw new NotFound('We couldn’t find that device.')
  const b = await getBuilding(db, viewer, d.code), month = monthOf(now, b.timezone), saved = await getReport(db, b, month, now)
  const [{ n }] = await db.q<{ n: number }>('select coalesce(sum(count), 0)::int as n from records where device_id = $1', [deviceId])
  const s = saved.report[d.place][d.simulated ? 'simulated' : 'real'], lines = (file: string) => file.replace('\uFEFF', '').trim().split('\r\n')
  return {
    stored: n, seen: s?.seen ?? 0, lead: s?.lead ?? 0, lb: s?.lb ?? [0, 0], hauler: b.hauler,
    forBuilding: lines(reportFile(saved)).filter((l) => l.startsWith(`${b.code},${month},${d.place},`) && l.includes(d.simulated ? ',simulated,' : ',real,')),
    forHauler: b.hauler_id ? lines(await haulerFile(db, viewer, month, now)).find((l) => l.startsWith(`${b.code},`)) ?? null : null,
  }
}
