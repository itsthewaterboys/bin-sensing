import { redirect } from 'next/navigation'
import { settings } from '@/settings'
import { listBuildings } from '@/server/buildings'
import { getDb } from '@/server/db'
import { needViewer } from './session'
export default async function Home() {
  const viewer = await needViewer()
  if (viewer.role === 'staff') { const mine = await listBuildings(await getDb(), viewer); if (mine.length === 1) redirect(`/b/${mine[0].code}`) }
  redirect(settings.audiences[viewer.role].home)
}
