import type { Transport } from './types'
import { SocketTransport } from './socketTransport'
import { PeerTransport } from './peerTransport'

let active: Transport | null = null

/**
 * The one place the app asks for a transport. The public (static) build will
 * return a PeerTransport here instead; nothing above this line changes.
 */
export function getTransport(): Transport {
  if (!active) {
    const env = (import.meta as any).env || {}
    const wantsStatic = env.VITE_STATIC_BUILD === '1' ||
      (typeof location !== 'undefined' && /[?&]static=1/.test(location.search))
    if (wantsStatic) {
      active = new PeerTransport()
    } else {
      active = new SocketTransport(env.VITE_SERVER_URL || undefined)
    }
  }
  return active
}

export * from './types'
