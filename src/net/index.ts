import type { Transport } from './types'
import { SocketTransport } from './socketTransport'

let active: Transport | null = null

/**
 * The one place the app asks for a transport. The public (static) build will
 * return a PeerTransport here instead; nothing above this line changes.
 */
export function getTransport(): Transport {
  if (!active) {
    const url = (import.meta as any).env?.VITE_SERVER_URL as string | undefined
    active = new SocketTransport(url || undefined)
  }
  return active
}

export * from './types'
