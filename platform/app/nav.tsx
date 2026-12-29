'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
export function Nav({ links, className = 'main-nav', exact }: { links: [string, string][]; className?: string; exact?: boolean }) {
  const path = usePathname()
  return links.length ? <nav className={className} aria-label={exact ? 'Building' : 'Platform'}>{links.map(([to, name]) => <Link key={to} href={to} aria-current={(exact ? path === to : path.startsWith(to) || (to === '/buildings' && path.startsWith('/b/'))) ? 'page' : undefined}>{name}</Link>)}</nav> : null
}
