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
  detained: number
  photos: number
  forgeries: number
  stats: {
    banked: number; value: number; arrests: number
    found: number; restored: number; photos: number; forgeriesMade: number
  }
}

export interface PaintingView {
  id: string
  state: 'original' | 'cut' | 'fake' | 'stolen'
  exposed: boolean
  fakeQuality: number
}

export interface NpcView {
  id: string; x: number; z: number; yaw: number; moving: boolean; color: string; scale: number
}

export interface Snapshot {
  state: Phase | 'empty'
  hostId: string | null
  settings?: {
    minutes: number; paintings: number; guards: number; forgeryThreshold: number
    cutDifficulty: 'easy' | 'hard'; showItems: boolean
  }
  code: string
  timeLeft: number
  duration: number
  target: number
  scores: { thieves: number; security: number }
  winner: 'thieves' | 'security' | null
  players: PlayerView[]
  paintings: PaintingView[]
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
  fake?: boolean
  winner?: string
  [k: string]: unknown
}

export interface PrivateState {
  photos: string[]
  forgeries: Record<string, number>
  carrying: string | null
}

export interface JoinInfo { id: string; code: string; rejoined?: boolean }

export type TransportEvent =
  | { kind: 'joined'; info: JoinInfo }
  | { kind: 'state'; snap: Snapshot }
  | { kind: 'me'; priv: PrivateState }
  | { kind: 'events'; events: GameEvent[] }
  | { kind: 'err'; message: string }
  | { kind: 'status'; status: 'connecting' | 'connected' | 'disconnected' }

export interface Transport {
  readonly name: string
  createRoom(name: string): void
  joinRoom(code: string, name: string): void
  rejoinRoom(code: string, id: string): void
  leaveRoom(): void
  setTeam(team: 'thief' | 'security'): void
  setColor(index: number): void
  setReady(ready: boolean): void
  startMatch(): void
  rematch(): void
  sendSettings(patch: Record<string, unknown>): void
  sendInput(x: number, z: number, yaw: number, run: boolean): void
  sendAction(kind: string, payload?: Record<string, unknown>): void
  on(fn: (e: TransportEvent) => void): () => void
  close(): void
}
