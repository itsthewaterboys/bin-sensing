import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { ReactNode } from 'react'
import { Page } from '../parts'
export const metadata = { title: 'What’s new' }
const inline = (s: string): ReactNode[] => s.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/).map((p, i) => p.startsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : p.startsWith('[') ? p.slice(1, p.indexOf(']')) : p)
// Reads the same release notes that people see on GitHub.
export default function WhatsNew() {
  let text = ''
  try { text = readFileSync(path.join(process.cwd(), '..', 'CHANGELOG.md'), 'utf8') } catch {}
  const notes = text.slice(Math.max(0, text.search(/^## /m)))
  return <Page title="What’s new"><div className="notes">{notes.split('\n').filter(Boolean).map((l, i) => l.startsWith('### ') ? <h3 key={i}>{l.slice(4)}</h3> : l.startsWith('## ') ? <h2 key={i}>{l.slice(3)}</h2> : l.startsWith('- ') ? <p key={i} className="li">{inline(l.slice(2))}</p> : <p key={i}>{inline(l)}</p>)}</div></Page>
}
