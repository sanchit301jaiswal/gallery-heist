// The transport seam.
//
// Everything above this line (UI, 3D scene, input) talks to a Transport and
// nothing else. Two implementations exist:
//   socketTransport  - client/server over socket.io (local + LAN build)
//   peerTransport    - host-authoritative over PeerJS (static/GitHub Pages build)
// Both carry exactly the same messages, so the game code is identical.

export type Phase = 'menu' | 'lobby' | 'playing' | 'ended'

export interface PlayerView {
  id: string
  name: string
  team: 'thief' | 'security'
  color: string
  colorIndex: number
  x: number
  z: number
  yaw: number
  moving: boolean
  run: boolean
  ready: boolean
  exposed: boolean
  wrongArrests: number
  arrestsLeft: number
  carryingPlayer: string | null
  carriedBy: string | null
  carrying: string | null
  /** held: 1 while carried or locked up, 0 when free */
  detained: number
  /** the cell escape puzzle, when security has locked this player up */
  cell: CellView | null
  /** in the cell, waiting for a teammate or the lock puzzle */
  jailed: boolean
  photos: number
  forgeries: number
  /** what is in the three slots, in order (item type ids) */
  items: string[]
  /** how many slots this player has */
  slots: number
  /** what the body is doing; the server owns it, the client renders it */
  posture: 'stand' | 'stroll' | 'sit' | 'stare'
  /** 0..1 through a jump, 0 with the feet down */
  jump: number
  /** what a guard could notice from across the room (no meter, just behaviour) */
  tell: PlayerTell
  stats: {
    banked: number; value: number; arrests: number
    found: number; restored: number; photos: number; forgeriesMade: number
  }
}

/** The cell wall puzzle: a 4x4 picture board with one empty slot. */
export interface CellView {
  /** slot i shows tile tiles[i]; tile 15 is the empty slot */
  tiles: number[]
  blank: number
  moves: number
  /** which painting is on the wall (its art seed) */
  seed: number
  /** when this board was handed out; the client keys "closed" on it */
  at: number
}

export interface PlayerTell {
  running: boolean
  jumping: boolean
  /** walking against the local flow of the crowd */
  againstFlow: boolean
  /** dot of the player's heading with the crowd flow, -1..1 */
  flowDot: number
  strolling: boolean
  seated: boolean
  staring: boolean
}

export interface ItemView {
  id: string
  type: string
  x: number
  z: number
  /** the drawer it is still sitting in, or null once it is out in the world */
  container: string | null
}

export interface ContainerView {
  id: string
  searched: boolean
}

export interface LockView {
  id: string
  open: boolean
}

export interface CrowdView {
  seed: number
  count: number
  t: number
}

export interface PaintingView {
  id: string
  state: 'original' | 'cut' | 'fake' | 'stolen'
  exposed: boolean
  fakeQuality: number
  /** guards who have examined this frame and read the brushwork */
  fakeSeenBy: string[]
}

/** A rolled canvas out of its frame, lying on the floor where it landed */
export interface LooseRoll { painting: string; x: number; z: number }

export interface NpcView {
  id: string; x: number; z: number; yaw: number; moving: boolean; color: string; scale: number
}

export interface Snapshot {
  state: Phase | 'empty'
  hostId: string | null
  settings?: {
    minutes: number; paintings: number; guards: number; forgeryThreshold: number
    cutDifficulty: 'easy' | 'hard'
  }
  /** how the roles came out of the deal this round */
  deal?: { thieves: number; guards: number } | null
  code: string
  timeLeft: number
  duration: number
  target: number
  scores: { thieves: number; security: number }
  winner: 'thieves' | 'security' | null
  /** why the round ended: the target was reached, everyone was jailed, or the clock ran out */
  endReason?: 'target' | 'jailed' | 'clock' | 'fired' | null
  players: PlayerView[]
  paintings: PaintingView[]
  /** rolls dropped or thrown short: recoverable, never lost */
  loose: LooseRoll[]
  /** tools on the floor or in a drawer somebody has opened */
  items: ItemView[]
  containers: ContainerView[]
  locks: LockView[]
  /** the crowd is deterministic: seed + count + clock is the whole state */
  crowd: CrowdView
  /** kept for older clients; the crowd above replaces it */
  npcs: NpcView[]
}

export type GameEvent = {
  type: string
  t?: number
  id?: string
  target?: string
  painting?: string
  value?: number
  quality?: number
  moves?: number
  fake?: boolean
  winner?: string
  [k: string]: unknown
}

export interface PrivateState {
  photos: string[]
  forgeries: Record<string, number>
  carrying: string | null
  items: string[]
  /** keypad digits pinned to the HUD: one note reveals one position */
  digits: { pos: number; digit: string }[]
  sel: number
}

export interface InputExtra {
  stroll?: boolean
  jump?: boolean
  posture?: 'stand' | 'stroll' | 'sit' | 'stare'
}

export interface JoinInfo { id: string; code: string; rejoined?: boolean; hosted?: boolean }

export type TransportEvent =
  | { kind: 'joined'; info: JoinInfo }
  | { kind: 'state'; snap: Snapshot }
  | { kind: 'me'; priv: PrivateState }
  | { kind: 'events'; events: GameEvent[] }
  | { kind: 'err'; message: string }
  | { kind: 'status'; status: 'connecting' | 'connected' | 'disconnected' }
  | { kind: 'privreq' }
  // the room is gone for good (the host closed the tab): back to the menu
  | { kind: 'lost'; message: string }

export interface Transport {
  readonly name: string
  createRoom(name: string): void
  joinRoom(code: string, name: string): void
  rejoinRoom(code: string, id: string): void
  leaveRoom(): void
  setColor(index: number, target?: string): void
  randomise(): void
  setReady(ready: boolean): void
  startMatch(): void
  rematch(): void
  sendSettings(patch: Record<string, unknown>): void
  /** hand this client's private state to whoever is hosting now */
  sendPrivate(priv: any): void
  sendInput(x: number, z: number, yaw: number, run: boolean, extra?: InputExtra): void
  sendAction(kind: string, payload?: Record<string, unknown>): void
  on(fn: (e: TransportEvent) => void): () => void
  close(): void
}
