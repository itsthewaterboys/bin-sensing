import { cookies, headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { cache } from 'react'
import { getBuilding } from '@/server/buildings'
import { getDb } from '@/server/db'
import { viewerFor } from '@/server/people'
import { NotFound, type Viewer } from '@/server/rules'

const COOKIE = 'bin_session'
export const demo = () => process.env.DEMO === '1'
export const currentToken = async () => (await cookies()).get(COOKIE)?.value
export const currentViewer = cache(async () => viewerFor(await getDb(), await currentToken()))
export async function needViewer(): Promise<Viewer> {
  const v = await currentViewer()
  if (!v) redirect('/sign-in')
  return v
}
export async function needOperator() {
  const v = await needViewer()
  if (v.role !== 'operator') notFound()
  return v
}
export async function needBuilding(code: string) {
  const viewer = await needViewer(), db = await getDb()
  try { return { viewer, db, b: await getBuilding(db, viewer, decodeURIComponent(code)) } }
  catch (e) { if (e instanceof NotFound) notFound(); throw e }
}
export async function keepSession(token: string) {
  const secure = (await headers()).get('x-forwarded-proto') === 'https'
  ;(await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 30 * 86400 })
}
export const dropSession = async () => { (await cookies()).delete(COOKIE) }
