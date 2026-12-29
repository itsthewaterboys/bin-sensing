import type { ReactNode } from 'react'
import { may } from '@/server/rules'
import { Nav } from '../../nav'
import { needBuilding } from '../../session'

export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ code: string }> }) {
  const { viewer, b } = await needBuilding((await params).code), at = `/b/${b.code}`
  const links: [string, string][] = b.withdrawn_at ? [[`${at}/setup`, 'Setup']] : [[at, 'Report'],
    ...(may(viewer, 'see lines', b) ? [[`${at}/record`, 'Record'], [`${at}/count`, 'Hand count']] as [string, string][] : []),
    [`${at}/pickups`, 'Pickups'], ...(may(viewer, 'run', b) ? [[`${at}/setup`, 'Setup']] as [string, string][] : [])]
  return <><Nav links={links} className="sub-nav" exact />{children}</>
}
