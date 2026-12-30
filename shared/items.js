// Tools as physical items.
//
// The reference game starts every thief empty-handed: the first minute is a
// search, not a loadout. Five heist tools (Camera, Paint Supplies, Utility
// Knife, Tape and the Canvas Roll that appears when you cut) plus three access
// items (Brass Key, keypad sticky notes, a Guard Keycard) are scattered across
// drawers, desks, cabinets and locked rooms, and the player carries three at a
// time.
//
// Sources for that shape, checked 29 Dec 2026:
//   tonticsgalleryheist.wiki/gameplay/tontics-gallery-heist-tools-and-items/
//   tonticsgalleryheist.wiki/gameplay/tontics-gallery-heist-controls/
//   tontics.org/tools-items/
//   Steam news, 22 Dec 2026 ("See Where Your Task Items Are")
//
// This file is plain data, imported by the server, the peer host and the client.

/** How many items a thief can carry. See docs/ITEMS.md for the reasoning. */
export const SLOTS = 3

export const ITEM_TYPES = {
  camera: {
    id: 'camera', name: 'Camera', short: 'CAM', slot: true, tone: '#cfd6dc',
    hint: 'Photograph a work: hold E at a frame'
  },
  paints: {
    id: 'paints', name: 'Paint Supplies', short: 'PAINT', slot: true, tone: '#c98a2a',
    hint: 'Paint a forgery at a conservation table'
  },
  knife: {
    id: 'knife', name: 'Utility Knife', short: 'KNIFE', slot: true, tone: '#e2c25a',
    hint: 'Cut a canvas out of its frame'
  },
  tape: {
    id: 'tape', name: 'Tape', short: 'TAPE', slot: true, tone: '#d8d2c4',
    hint: 'Tape a forgery into an empty frame'
  },
  brasskey: {
    id: 'brasskey', name: 'Brass Key', short: 'KEY', slot: true, tone: '#d9b05a',
    hint: 'Opens the vault door'
  },
  keycard: {
    id: 'keycard', name: 'Guard Keycard', short: 'CARD', slot: true, tone: '#6fa8dc',
    hint: 'Opens the security office'
  },
  note: {
    id: 'note', name: 'Sticky Note', short: 'NOTE', slot: false, tone: '#efe08a',
    hint: 'Pins a keypad digit to your HUD (takes no slot)'
  }
}

/**
 * Searchable furniture. `items` are the item types inside, in order.
 * `pos` is [x, z] on the floor; `rotY` turns the front of the piece (+z local)
 * into the room. `size` is the footprint [width, depth] for collision.
 */
export const CONTAINERS = [
  // --- south gallery: the reception desk the thieves come in past ---------
  { id: 'south-desk', kind: 'desk', label: 'reception desk', pos: [4.6, 22.6], rotY: Math.PI, room: 'south', size: [1.7, 0.85], items: ['camera'] },
  { id: 'south-cabinet', kind: 'cabinet', label: 'filing cabinet', pos: [-8.2, 21.0], rotY: Math.PI / 2, room: 'south', size: [1.0, 0.55], items: ['note'] },

  // --- atrium ------------------------------------------------------------
  { id: 'atrium-cabinet', kind: 'cabinet', label: 'side cabinet', pos: [-7.1, 3.0], rotY: Math.PI / 2, room: 'atrium', size: [1.0, 0.55], items: ['brasskey'] },

  // --- north gallery -----------------------------------------------------
  { id: 'north-locker', kind: 'locker', label: 'guard locker', pos: [8.3, -13.4], rotY: -Math.PI / 2, room: 'north', size: [0.9, 0.55], items: ['keycard'] },
  { id: 'north-drawer', kind: 'drawer', label: 'chest of drawers', pos: [-4.2, -25.9], rotY: 0, room: 'north', size: [1.0, 0.6], items: ['note'] },

  // --- east gallery ------------------------------------------------------
  { id: 'east-table', kind: 'table', label: 'side table', pos: [26.0, 2.6], rotY: -Math.PI / 2, room: 'east', size: [1.3, 0.7], items: ['tape'] },

  // --- west gallery ------------------------------------------------------
  { id: 'west-cabinet', kind: 'cabinet', label: 'store cabinet', pos: [-26.0, -2.6], rotY: Math.PI / 2, room: 'west', size: [1.0, 0.55], items: ['paints'] },
  { id: 'west-drawer', kind: 'drawer', label: 'chest of drawers', pos: [-23.6, 7.9], rotY: Math.PI, room: 'west', size: [1.0, 0.6], items: [] },

  // --- behind the locked doors -------------------------------------------
  { id: 'vault-safe', kind: 'safe', label: 'vault safe', pos: [14.6, -20.8], rotY: 0, room: 'vault', size: [1.6, 0.9], items: ['knife'] },
  { id: 'office-desk', kind: 'desk', label: 'office desk', pos: [-14.6, -20.7], rotY: 0, room: 'office', size: [1.7, 0.85], items: ['note'] }
]

export const CONTAINER_BY_ID = Object.fromEntries(CONTAINERS.map(c => [c.id, c]))

/** Where the keypad code comes from: one digit per sticky note, three digits. */
export const CODE_LENGTH = 3

export function containerLabel(kind) {
  return ({
    desk: 'the desk', cabinet: 'the cabinet', drawer: 'the drawer',
    locker: 'the locker', table: 'the table', safe: 'the safe'
  })[kind] || 'it'
}
