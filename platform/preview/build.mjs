// Packs the platform into preview/out: one page that runs everything inside the browser.
import { build } from 'esbuild'
import { gzipSync } from 'node:zlib'
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { openLocal, migrate, splitSql } from '../server/db.ts'
import { firstMaterials } from '../server/materials.ts'
import { seed } from '../server/seed.ts'
import { settings } from '../settings.ts'

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here), out = path.join(here, 'out'), dist = path.join(root, 'node_modules/@electric-sql/pglite/dist')
process.chdir(root)
rmSync(out, { recursive: true, force: true }); mkdirSync(path.join(out, 'parts'), { recursive: true })

// The sample: the same made-up buildings as `npm run seed`, saved as rows.
const now = new Date(), db = await openLocal()
await migrate(db); await firstMaterials(db); await seed(db, now)
const ORDER = ['haulers', 'buildings', 'consents', 'people', 'person_buildings', 'devices', 'records', 'health', 'material_sets', 'reports', 'hand_checks', 'hand_counts', 'changes']
const tables = []
for (const name of ORDER) tables.push({ name, rows: (await db.q(`select to_jsonb(t) as r from ${name} t`)).map((x) => x.r) })
await db.close()
const schema = readdirSync('db/migrations').sort().flatMap((f) => splitSql(readFileSync(`db/migrations/${f}`, 'utf8')))

let bytes = 0
const part = (name, data) => { const text = JSON.stringify({ gz: gzipSync(data, { level: 9 }).toString('base64') }); bytes += text.length; writeFileSync(path.join(out, 'parts', `${name}.json`), text) }
part('pglite', readFileSync(path.join(dist, 'pglite.wasm')))
part('initdb', readFileSync(path.join(dist, 'initdb.wasm')))
part('disk', readFileSync(path.join(dist, 'pglite.data')))
part('sample', JSON.stringify({ at: +now, schema, tables }))

const stub = (f) => path.join(here, 'stubs', f)
const swaps = {
  name: 'swaps',
  setup(b) {
    b.onResolve({ filter: /^next\/(link|navigation|headers|cache|server)$/ }, () => ({ path: stub('navigation.tsx') }))
    b.onResolve({ filter: /^node:(crypto|util|fs|path)$/ }, (a) => (a.importer.includes('node_modules') ? undefined : { path: stub('node.ts') }))
    b.onResolve({ filter: /\/actions$/ }, (a) => (a.importer.includes('/stubs/') ? undefined : { path: stub('actions.ts') }))
    b.onResolve({ filter: /^(pg|(node:)?(fs|path|crypto|url|module|util|fs\/promises))$/ }, () => ({ path: 'none', namespace: 'none' }))
    b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'module.exports = {}', loader: 'js' }))
    b.onResolve({ filter: /\.css$|^@fontsource/ }, () => ({ path: 'none', namespace: 'none' }))
    // Files sit beside the page here, not at the top of a site.
    b.onLoad({ filter: /device\/(detector|run)\.tsx?$/ }, (a) => ({ contents: readFileSync(a.path, 'utf8').replaceAll(`'/model/`, `'./model/`), loader: a.path.endsWith('x') ? 'tsx' : 'ts' }))
  },
}
await build({
  entryPoints: [path.join(here, 'main.tsx')], outfile: path.join(out, 'app.js'), bundle: true, format: 'esm', platform: 'browser', target: 'safari16.4', minify: true, legalComments: 'eof', jsx: 'automatic', plugins: [swaps], tsconfig: path.join(root, 'tsconfig.json'), logLevel: 'warning', logOverride: { 'empty-import-meta': 'silent' },
  define: { 'process.cwd': 'String', 'process.env.NODE_ENV': '"production"', 'process.env.DEMO': '"1"', 'process.env.NEXT_PUBLIC_PREVIEW': '"1"', 'process.env.DATABASE_URL': 'undefined', 'process.env.MIGRATE': 'undefined', 'process.env.LOCAL_DATABASE': '""', __CHANGELOG__: JSON.stringify(readFileSync('../CHANGELOG.md', 'utf8')), __BYTES__: String(bytes) },
})
cpSync('public/model', path.join(out, 'model'), { recursive: true })
const font = readFileSync('node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2').toString('base64')
const mono = readFileSync('node_modules/@fontsource/space-mono/files/space-mono-latin-400-normal.woff2').toString('base64')
const colors = `:root{${Object.entries(settings.colors).map(([k, [light, dark]]) => `--${k}:light-dark(${light},${dark})`).join(';')}}`
writeFileSync(path.join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Bin sensing platform</title>
<meta name="claude:search" content="A working sample of the bin sensing platform with made-up buildings. See it as an operator, building staff or a hauler: a dashboard of buildings, a monthly report on loose mailers, hand counts, pickups, a trash chute and a simulated camera. Black, white and blue, for phones and computers.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>@font-face{font-family:"Instrument Sans Variable";src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:400 700;font-display:swap}
@font-face{font-family:"Space Mono";src:url(data:font/woff2;base64,${mono}) format("woff2");font-display:swap}
${colors}:root[data-theme=light]{color-scheme:light!important}:root[data-theme=dark]{color-scheme:dark!important}
${readFileSync('app/style.css', 'utf8')}
${readFileSync(path.join(here, 'preview.css'), 'utf8')}</style></head>
<body><div id="app"><main><h1>Bin sensing</h1><p id="say">Loading the platform</p><div class="loading"><i id="bar"></i></div><p class="muted small">The whole platform runs inside this page, so the first load takes a moment. Every building in it is made up.</p></main></div>
<script type="module" src="./app.js"></script></body></html>
`)
console.log(`preview/out is ready: ${(bytes / 1e6).toFixed(1)} MB of data beside the page`)
