// The app's own actions, with what Next.js does around them: follow a redirect, then show what changed.
import * as real from '../../app/actions'
import { Go, place } from './navigation'
type Fn = (...a: any[]) => Promise<any>
const wrap = (f: Fn): Fn => async (...a) => {
  try { const out = await f(...a); place.refresh(); return out }
  catch (e) { if (e instanceof Go) { place.go(e.to); return {} } throw e }
}
export type { Reply } from '../../app/actions'
export const signIn = wrap(real.signIn) as typeof real.signIn
export const setUp = wrap(real.setUp) as typeof real.setUp
export const join = wrap(real.join) as typeof real.join
export const demoSignIn = wrap(real.demoSignIn) as typeof real.demoSignIn
export const signOut = wrap(real.signOut) as typeof real.signOut
export const tapFull = wrap(real.tapFull) as typeof real.tapFull
export const logPickup = wrap(real.logPickup) as typeof real.logPickup
export const undo = wrap(real.undo) as typeof real.undo
export const beginCheck = wrap(real.beginCheck) as typeof real.beginCheck
export const addCount = wrap(real.addCount) as typeof real.addCount
export const stopCheck = wrap(real.stopCheck) as typeof real.stopCheck
export const addBuilding = wrap(real.addBuilding) as typeof real.addBuilding
export const addDevice = wrap(real.addDevice) as typeof real.addDevice
export const newKey = wrap(real.newKey) as typeof real.newKey
export const retireDevice = wrap(real.retireDevice) as typeof real.retireDevice
export const setSharing = wrap(real.setSharing) as typeof real.setSharing
export const withdraw = wrap(real.withdraw) as typeof real.withdraw
export const deleteNow = wrap(real.deleteNow) as typeof real.deleteNow
export const addPerson = wrap(real.addPerson) as typeof real.addPerson
export const newInvite = wrap(real.newInvite) as typeof real.newInvite
export const turnOff = wrap(real.turnOff) as typeof real.turnOff
export const saveHauler = wrap(real.saveHauler) as typeof real.saveHauler
export const setMyStop = wrap(real.setMyStop) as typeof real.setMyStop
export const changeMaterials = wrap(real.changeMaterials) as typeof real.changeMaterials
export const takeDevice = wrap(real.takeDevice) as typeof real.takeDevice
export const pathTotals = wrap(real.pathTotals) as typeof real.pathTotals
