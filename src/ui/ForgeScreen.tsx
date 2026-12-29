import { useMemo } from 'react'
import { live, net, setForgeOpen } from '../store'
import { ForgePainting } from './forge'
import { artDataUrl } from '../game/textures'
// @ts-ignore
import { PAINTINGS } from '../../shared/world.js'

/**
 * The forged-painting screen: a real canvas, brushes, a pinned reference photo
 * and a likeness bar against the host's pass line.
 */
export function ForgeScreen() {
  const priv: any = live.priv || {}
  const photos: string[] = priv.photos || []
  const forgeries: Record<string, number> = priv.forgeries || {}
  const threshold = live.snap?.settings?.forgeryThreshold ?? 60
  const targets = useMemo(() => {
    return photos
      .filter((id: string) => forgeries[id] === undefined)
      .map((id: string) => {
        const p = (PAINTINGS as any[]).find(x => x.id === id)
        if (!p) return null
        return { id, title: p.title, image: artDataUrl(p.seed, 512, 400) }
      })
      .filter(Boolean) as { id: string; title: string; image: string }[]
  }, [photos, forgeries])

  if (!targets.length) return null
  return (
    <ForgePainting
      targets={targets}
      threshold={threshold}
      initialTargetId={targets[0].id}
      onCancel={() => setForgeOpen(false)}
      onFinish={(r: any) => {
        net.sendAction('forge', { painting: r.targetId, quality: Math.round(r.likeness) })
        setForgeOpen(false)
      }}
    />
  )
}
