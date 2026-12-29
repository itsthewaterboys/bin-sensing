// Who may do what. Every screen, action and file asks here, and nowhere else decides.
export type Viewer = { id: string; label: string; role: 'operator' | 'staff' | 'hauler'; haulerId: string | null; buildingIds: string[] }
export type Place = { id: string; hauler_id: string | null; withdrawn_at: Date | null }

export class Refused extends Error {} // shown to the person as it is
export class NotFound extends Error {} // also used when a building exists but isn't theirs

export type Deed =
  | 'run' // set up buildings, devices, people, materials and shared files
  | 'see lines' | 'see report' | 'see device'
  | 'tap full' | 'hand count' | 'log pickup'

const allowed: Record<Viewer['role'], Deed[]> = {
  operator: ['run', 'see lines', 'see report', 'see device', 'tap full', 'log pickup'],
  staff: ['see lines', 'see report', 'see device', 'tap full', 'hand count'],
  hauler: ['see report', 'log pickup'],
}

export function reaches(viewer: Viewer, building: Place) {
  if (viewer.role === 'operator') return true
  if (building.withdrawn_at) return false
  if (viewer.role === 'staff') return viewer.buildingIds.includes(building.id)
  return !!viewer.haulerId && building.hauler_id === viewer.haulerId
}
export const may = (viewer: Viewer, deed: Deed, building?: Place) =>
  allowed[viewer.role].includes(deed) && (building ? reaches(viewer, building) : deed === 'run')

export function must(viewer: Viewer, deed: Deed, building?: Place) {
  if (building && !reaches(viewer, building)) throw new NotFound('We couldn’t find that building.')
  if (!may(viewer, deed, building)) throw new Refused('Your sign-in can’t do that.')
}
