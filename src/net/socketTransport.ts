import { io, Socket } from 'socket.io-client'
import type { Transport, TransportEvent } from './types'

export class SocketTransport implements Transport {
  readonly name = 'socket.io'
  private socket: Socket
  private listeners = new Set<(e: TransportEvent) => void>()

  constructor(url?: string) {
    this.socket = url ? io(url, { transports: ['websocket', 'polling'] }) : io({ transports: ['websocket', 'polling'] })
    const emit = (e: TransportEvent) => this.listeners.forEach(fn => fn(e))
    this.socket.on('connect', () => emit({ kind: 'status', status: 'connected' }))
    this.socket.on('disconnect', () => emit({ kind: 'status', status: 'disconnected' }))
    this.socket.io.on('reconnect_attempt', () => emit({ kind: 'status', status: 'connecting' }))
    this.socket.on('joined', (info) => emit({ kind: 'joined', info }))
    this.socket.on('state', (snap) => emit({ kind: 'state', snap }))
    this.socket.on('me', (priv) => emit({ kind: 'me', priv }))
    this.socket.on('events', (events) => emit({ kind: 'events', events }))
    this.socket.on('err', ({ message }) => emit({ kind: 'err', message }))
  }

  on(fn: (e: TransportEvent) => void) { this.listeners.add(fn); return () => this.listeners.delete(fn) }
  createRoom(name: string) { this.socket.emit('create', { name }) }
  joinRoom(code: string, name: string) { this.socket.emit('join', { code, name }) }
  rejoinRoom(code: string, id: string) { this.socket.emit('rejoin', { code, id }) }
  leaveRoom() { this.socket.emit('leave') }
  setColor(index: number, target?: string) { this.socket.emit('color', { index, target }) }
  randomise() { this.socket.emit('randomise') }
  setReady(ready: boolean) { this.socket.emit('ready', { ready }) }
  startMatch() { this.socket.emit('start') }
  rematch() { this.socket.emit('rematch') }
  sendPrivate(priv: any) { this.socket.emit('priv', priv) }

  sendSettings(patch: Record<string, unknown>) { this.socket.emit('settings', patch) }
  sendInput(x: number, z: number, yaw: number, run: boolean, extra: Record<string, unknown> = {}) { this.socket.emit('input', { x, z, yaw, run, ...extra }) }
  sendAction(kind: string, payload: Record<string, unknown> = {}) { this.socket.emit('act', { kind, ...payload }) }
  close() { this.socket.close() }
}
