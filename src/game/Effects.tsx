import { Component, type ReactNode } from 'react'
import { EffectComposer, Bloom, SSAO } from '@react-three/postprocessing'
import { BlendFunction } from 'postprocessing'
import type { Quality } from './quality'

/**
 * Post-processing is the single biggest perceived-quality lever we have, but it
 * is also the thing most likely to fail on an odd GPU or driver. If anything in
 * the chain throws, we drop straight back to plain forward rendering instead of
 * showing a black screen.
 */
class Guard extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onFail() }
  render() { return this.state.failed ? null : this.props.children }
}

export function Effects({ q, onFail }: { q: Quality; onFail: () => void }) {
  if (!q.post) return null
  return (
    <Guard onFail={onFail}>
      <EffectComposer multisampling={q.name === 'high' ? 4 : 0} enableNormalPass={q.name === 'high'}>
        {q.name === 'high' ? (
          <SSAO
            intensity={10}
            radius={0.12}
            luminanceInfluence={0.55}
            color={[0,0,0] as any}
            worldDistanceThreshold={42}
            worldDistanceFalloff={6}
            worldProximityThreshold={1.2}
            worldProximityFalloff={0.2}
            blendFunction={BlendFunction.MULTIPLY}
          />
        ) : null}
        <Bloom
          intensity={q.name === 'high' ? 0.32 : 0.26}
          luminanceThreshold={1.05}
          luminanceSmoothing={0.28}
          mipmapBlur
          radius={0.6}
        />
      </EffectComposer>
    </Guard>
  )
}
