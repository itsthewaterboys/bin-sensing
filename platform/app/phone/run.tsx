'use client'
import { useEffect, useState } from 'react'
import { Running, type Device, type Kind } from '../device/run'
const KEY = 'bin-phone'
export function Phone({ kinds }: { kinds: Kind[] }) {
  const [key, setKey] = useState(''), [device, setDevice] = useState<Device | null>(null), [say, setSay] = useState('Checking the key.')
  useEffect(() => {
    // The key comes after the # so it is never part of a request, and it leaves the address bar at once.
    const k = location.hash.slice(1) || localStorage.getItem(KEY) || ''
    history.replaceState(null, '', location.pathname)
    if (!k) return setSay('Open this page with the link from the building’s Setup page.')
    fetch('/api/v1/device', { headers: { authorization: `Bearer ${k}` } }).then(async (r) => {
      if (r.ok) { localStorage.setItem(KEY, k); setKey(k); setDevice(await r.json()) }
      else { localStorage.removeItem(KEY); setSay('This key no longer works. Make a new one on the building’s Setup page.') }
    }, () => setSay('The platform didn’t answer. Reload to try again.'))
  }, [])
  return device ? <Running device={device} secret={key} kinds={kinds} away stop={() => { localStorage.removeItem(KEY); setDevice(null); setSay('Stopped. Open the link again to go on.') }} /> : <p role="status">{say}</p>
}
