import { useEffect, useState } from 'react'
import { ForgePainting, type ForgeResult, type ForgeTarget } from './ForgePainting'
import { DEMO_TARGETS } from './demoRefs'

/**
 * Standalone mount for the painting screen: no room, no 3D scene, no socket.
 *
 * Route: any URL carrying `forge` (a query param or a hash), e.g.
 *   /?forge=1&threshold=60
 *   /?forge=1&threshold=75&targets=3
 *   /?forge=1&refs=<encoded-url>|<encoded-url>
 *   #forge?threshold=55
 *
 * Params:
 *   threshold  pass line 0-100 (default 60)
 *   targets    how many demo references to offer (1-3, default 3)
 *   refs       pipe-separated image URLs; overrides the demo set
 *   target     index or id of the reference to open on
 */

export interface ForgeRoute {
  active: boolean
  threshold: number
  targets: ForgeTarget[]
  initialTargetId?: string
}

function parseQuery(search: string, hash: string): URLSearchParams {
  const params = new URLSearchParams(search)
  const h = hash.startsWith('#') ? hash.slice(1) : hash
  if (h.includes('?')) {
    const tail = h.slice(h.indexOf('?') + 1)
    for (const [k, v] of new URLSearchParams(tail)) params.set(k, v)
  }
  return params
}

export function readForgeRoute(location: Pick<Location, 'search' | 'hash'> = window.location): ForgeRoute {
  const params = parseQuery(location.search, location.hash)
  const hashActive = /(^#|&|;)forge(=|$|&)/.test(location.hash) || location.hash === '#forge'
  const active = params.has('forge') || hashActive
  if (!active) return { active: false, threshold: 60, targets: DEMO_TARGETS }

  const thresholdRaw = Number(params.get('threshold') ?? params.get('pass') ?? 60)
  const threshold = Number.isFinite(thresholdRaw) ? Math.min(100, Math.max(0, thresholdRaw)) : 60

  const refsParam = params.get('refs') || params.get('ref')
  let targets: ForgeTarget[]
  if (refsParam) {
    targets = refsParam
      .split('|')
      .map((s, i) => s.trim())
      .filter(Boolean)
      .map((image, i) => ({ id: `ref-${i}`, title: `Photograph ${i + 1}`, image }))
  } else {
    const countRaw = Number(params.get('targets') ?? 3)
    const count = Number.isFinite(countRaw) ? Math.min(DEMO_TARGETS.length, Math.max(1, countRaw)) : 3
    targets = DEMO_TARGETS.slice(0, count)
  }

  const pick = params.get('target')
  let initialTargetId: string | undefined
  if (pick != null) {
    const asIndex = Number(pick)
    initialTargetId = Number.isFinite(asIndex) && targets[asIndex] ? targets[asIndex].id : pick
  }

  return { active, threshold, targets, initialTargetId }
}

export interface ForgeStandaloneProps {
  threshold: number
  targets: ForgeTarget[]
  initialTargetId?: string
}

/** Mounts the screen plus a plain result card, so a headless run can see it finish. */
export function ForgeStandalone({ threshold, targets, initialTargetId }: ForgeStandaloneProps) {
  const [result, setResult] = useState<ForgeResult | null>(null)
  const [cancelled, setCancelled] = useState(false)
  const [round, setRound] = useState(0)

  useEffect(() => {
    // Lets a headless driver read the last outcome without scraping the DOM.
    ;(window as any).__forgeResult = result
  }, [result])

  if (result) {
    return (
      <div className="forge-standalone-result" data-testid="forge-result" data-likeness={result.likeness}>
        <h2>Forgery signed off</h2>
        <p>
          <b>{result.likeness.toFixed(1)}%</b> likeness against a {result.threshold.toFixed(0)}% pass line.
        </p>
        <img src={result.image} alt="finished forgery" />
        <button
          type="button"
          className="forge-btn finish ready"
          onClick={() => {
            setResult(null)
            setRound(r => r + 1)
          }}
        >
          PAINT ANOTHER
        </button>
      </div>
    )
  }

  if (cancelled) {
    return (
      <div className="forge-standalone-result" data-testid="forge-cancelled">
        <h2>Left the canvas</h2>
        <button type="button" className="forge-btn finish ready" onClick={() => setCancelled(false)}>
          BACK TO THE PAINTING
        </button>
      </div>
    )
  }

  return (
    <ForgePainting
      key={round}
      targets={targets}
      threshold={threshold}
      initialTargetId={initialTargetId}
      onCancel={() => setCancelled(true)}
      onFinish={r => setResult(r)}
    />
  )
}
