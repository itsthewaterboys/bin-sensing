import '@fontsource-variable/instrument-sans'
import '@fontsource/space-mono/400.css'
import './style.css'
import type { Metadata, Viewport } from 'next'
import { headers } from 'next/headers'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { settings } from '@/settings'
import { signOut } from './actions'
import { Nav } from './nav'
import { currentViewer } from './session'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: { default: settings.name, template: `%s · ${settings.name}` }, robots: { index: false } }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, colorScheme: 'light dark' }

const colors = `:root{${Object.entries(settings.colors).map(([k, [light, dark]]) => `--${k}:light-dark(${light},${dark})`).join(';')}}`
const LINKS = {
  operator: [['/buildings', 'Buildings'], ['/stops', 'Stops'], ['/supply', 'Supply'], ['/devices', 'Devices'], ['/people', 'People'], ['/materials', 'Materials']],
  hauler: [['/stops', 'Stops'], ['/buildings', 'Buildings'], ['/haulers', 'Stop weight']],
  staff: [['/buildings', 'Buildings']],
}
export default async function Layout({ children }: { children: ReactNode }) {
  const viewer = await currentViewer(), nonce = (await headers()).get('x-nonce') ?? undefined
  const links = viewer ? LINKS[viewer.role].filter(() => viewer.role !== 'staff' || viewer.buildingIds.length > 1) : []
  return (
    <html lang="en">
      <head><style nonce={nonce} dangerouslySetInnerHTML={{ __html: colors }} /></head>
      <body>
        <a className="skip" href="#main">Skip to the page</a>
        <header className="top">
          <Link href="/" className="brand">{settings.name}</Link>
          {viewer && <Nav links={links as [string, string][]} />}
          {viewer && <form action={signOut} className="who"><span className="muted">{viewer.label}</span><button className="link">Sign out</button></form>}
        </header>
        {children}
        <footer className="foot muted small"><Link href="/whats-new">What’s new</Link><span>Early concept. It keeps counts and never pictures.</span></footer>
      </body>
    </html>
  )
}
