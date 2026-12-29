import { getBuilding } from '@/server/buildings'
import { hidden } from '@/server/checks'
import { getDb } from '@/server/db'
import { cityFile, haulerFile, nanoFile, reportFile } from '@/server/files'
import { getReport } from '@/server/report'
import { must, NotFound, Refused } from '@/server/rules'
import { isMonth, monthOf } from '@/server/time'
import { currentViewer } from '@/app/session'

const no = (status: number, text: string) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } })
export async function GET(request: Request, { params }: { params: Promise<{ which: string }> }) {
  const viewer = await currentViewer()
  if (!viewer) return no(401, 'Sign in first.')
  const { which } = await params, query = new URL(request.url).searchParams, month = query.get('month')
  if (!isMonth(month) || month > monthOf(new Date(), 'UTC')) return no(400, 'Choose a month.')
  const db = await getDb()
  try {
    let file: string, name: string
    if (which === 'report') {
      const b = await getBuilding(db, viewer, query.get('code') ?? '')
      must(viewer, 'see report', b)
      if (await hidden(db, viewer, b)) return no(409, 'The camera’s numbers stay hidden until both hand counts are in.')
      file = reportFile(await getReport(db, b, month)); name = `report-${b.code}-${month}`
    } else if (which === 'city') { file = await cityFile(db, viewer, month); name = `city-sample-${month}` }
    else if (which === 'nano') { file = await nanoFile(db, viewer, month); name = `nano-factory-sample-${month}` }
    else if (which === 'stops') { file = await haulerFile(db, viewer, month); name = `stops-${month}` }
    else return no(404, 'There is no such file.')
    return new Response(file, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}.csv"`, 'cache-control': 'private, no-store' } })
  } catch (e) {
    if (e instanceof NotFound) return no(404, e.message)
    if (e instanceof Refused) return no(403, e.message)
    throw e
  }
}
