// A simulated device you can run beside the platform.
//   BIN_KEY=bin_... npm run device                 drops an item every few seconds
//   BIN_KEY=bin_... npm run device -- drop 10      drops ten items, sends them and stops
// Add --chute for a chute, --url for another address. Type "wifi" and Enter to cut or restore the connection.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { httpSender, Outbox, type State } from './outbox'
import { BIN, CHUTE, item, pick } from './simulated'

const args = process.argv.slice(2)
const after = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const key = process.env.BIN_KEY
if (!key) { console.error('Set BIN_KEY to the key shown when you added the device.'); process.exit(1) }
const url = `${(after('--url') ?? 'http://localhost:3000').replace(/\/$/, '')}/api/v1/items`
const mix = args.includes('--chute') ? CHUTE : BIN

// The waiting lines live in a file, so pulling the plug loses nothing. The key itself is never written down.
const file = path.join(process.cwd(), '.data', `outbox-${createHash('sha256').update(key).digest('hex').slice(0, 12)}.json`)
mkdirSync(path.dirname(file), { recursive: true })
const saved: State = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : Outbox.empty()
const keep = (s: State) => { writeFileSync(`${file}.new`, JSON.stringify(s)); renameSync(`${file}.new`, file) }

let wifi = !args.includes('--offline')
const send = httpSender(url, key)
const box = new Outbox(saved, keep, (b) => (wifi ? send(b) : Promise.reject(new Error('offline'))))
const words = { sent: 'sent', offline: 'waiting for a connection', stopped: 'refused. Check the key and the building’s consent' }
const tell = (r: keyof typeof words) => console.log(`  ${words[r]}, ${box.waiting} waiting${box.state.refused ? `, ${box.state.refused} set aside` : ''}`)

const drop = () => { const kind = pick(mix, Math.random); box.add(item(kind)); console.log(`dropped: ${kind.replace('_', ' ')} (simulated)`) }
box.on()
if (args[0] === 'drop') {
  for (let i = 0; i < Number(args[1] ?? 1); i++) drop()
  const r = await box.flush(); tell(r)
  process.exit(r === 'stopped' ? 1 : 0)
}
console.log('Simulated device is on. Type "wifi" and Enter to cut or restore the connection. Ctrl+C stops it.')
createInterface({ input: process.stdin }).on('line', async (l) => {
  if (l.trim() === 'wifi') { wifi = !wifi; console.log(`Wi-Fi ${wifi ? 'on' : 'off'}`); if (wifi) tell(await box.flush()) } else { drop(); tell(await box.flush()) }
})
const loop = async () => { box.on(); drop(); tell(await box.flush()); setTimeout(loop, 2000 + Math.random() * 6000) }
void loop()
