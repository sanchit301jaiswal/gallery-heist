// Cosmetic replay of a thrown roll. The server owns the outcome; this only
// replays the arc the server already resolved, using the same throwPath, so the
// roll you watch fly is the roll the server computed.
// @ts-ignore
import { throwPath } from '../../shared/world.js'

export interface Flight {
  pts: { x: number; y: number; z: number }[]
  t: number
  dur: number
  banked: boolean
}

export const flights: Flight[] = []

export function launchFlight(ev: any) {
  const from = ev.from || { x: 0, z: 0 }
  const path = throwPath(from.x, from.z, Number(ev.ax) || 0, Number(ev.az) || 1, Number(ev.power) || 0)
  const pts = path.pts.slice()
  if (!ev.banked && ev.land) pts.push({ x: ev.land.x, y: 0.14, z: ev.land.z })
  flights.push({ pts, t: 0, dur: 0.62, banked: !!ev.banked })
  if (flights.length > 5) flights.shift()
}
