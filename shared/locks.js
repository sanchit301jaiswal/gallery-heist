// Locked rooms: the vault and the security office.
//
// Both hang off the north gallery, one either side, and both are entered
// through a single doorway that starts shut. The rooms are plain data here so
// that world.js (walls, colliders, floors) and the client renderer (door leaves,
// ceilings) both read the same numbers. Nothing in this file is node-only.
//
// The item that opens each door is named on the lock (`item`), so a tool does
// its job by being in the inventory - there is no second "ability" path.

export const LOCK_ROOMS = [
  { id: 'vault', name: 'The Vault', rect: [9.3, -21.4, 19.4, -11.6] },
  { id: 'office', name: 'Security Office', rect: [-19.4, -21.4, -9.3, -11.6] }
]

// 0.6 m walls, same as the rest of the museum. The north gallery's side walls
// are split in world.js to leave a 2.4 m doorway at z -17.6..-15.2.
function wall(cx, cz, w, d) {
  return { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, h: 7 }
}

export const LOCK_WALLS = [
  // vault: north, south, east
  wall(14.5, -21.7, 10.4, 0.6),
  wall(14.5, -11.3, 10.4, 0.6),
  wall(19.7, -16.5, 0.6, 10.4),
  // office: north, south, west
  wall(-14.5, -21.7, 10.4, 0.6),
  wall(-14.5, -11.3, 10.4, 0.6),
  wall(-19.7, -16.5, 0.6, 10.4)
]

export const LOCK_CEILINGS = LOCK_ROOMS.map(r => r.rect)

// hinge: the corner the leaf swings from. leaf: the width of the door.
// swing: the angle the leaf turns through when the lock opens (radians, about
// the hinge, +x is positive). The leaf runs along +z from the hinge when shut.
export const LOCKS = [
  {
    id: 'vault', kind: 'key', item: 'brasskey', name: 'Vault door', short: 'Vault',
    room: 'vault', hinge: [9, -17.6], leaf: 2.4, swing: 1.55, sign: 'VAULT'
  },
  {
    id: 'office', kind: 'key', item: 'keycard', name: 'Security office door', short: 'Security office',
    room: 'office', hinge: [-9, -17.6], leaf: 2.4, swing: -1.55, sign: 'SECURITY'
  }
]

// Where you stand to work a lock (the middle of its doorway).
export function lockAt(lock) {
  return { x: lock.hinge[0], z: lock.hinge[1] + lock.leaf / 2 }
}

// The doorway itself, as a collider. Tagged with the lock id so collision can
// skip it while the door is open. h is kept under 2.2 so the camera's wall
// probe treats the doorway as furniture rather than pulling the view in.
export const DOOR_COLLIDERS = LOCKS.map(l => {
  const x = l.hinge[0], z = l.hinge[1]
  return { minX: x - 0.3, maxX: x + 0.3, minZ: z, maxZ: z + l.leaf, h: 2.1, lock: l.id }
})
