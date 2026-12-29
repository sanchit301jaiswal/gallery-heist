import { useEffect, useMemo, useRef, useState } from 'react'
import { live, net, setForgeOpen, pushToast } from '../store'
import { sfx } from '../game/audio'
// @ts-ignore
import { PAINTINGS } from '../../shared/world.js'

const ROUNDS = 3

export function ForgeModal() {
  const priv = live.priv
  const options = useMemo(
    () => priv.photos.filter((id: string) => !priv.forgeries[id]).map((id: string) => PAINTINGS.find((p: any) => p.id === id)).filter(Boolean),
    [priv.photos, priv.forgeries]
  )
  const [chosen, setChosen] = useState<string | null>(options[0]?.id || null)
  const [stage, setStage] = useState<'pick' | 'play' | 'done'>('pick')
  const [round, setRound] = useState(0)
  const [hits, setHits] = useState<number[]>([])
  const [needle, setNeedle] = useState(0)
  const [zone, setZone] = useState({ c: 0.5, w: 0.16 })
  const raf = useRef(0)
  const needleRef = useRef(0)
  const dir = useRef(1)
  const speed = useRef(0.85)

  useEffect(() => {
    if (stage !== 'play') return
    const loop = () => {
      needleRef.current += dir.current * speed.current * 0.016
      if (needleRef.current > 1) { needleRef.current = 1; dir.current = -1 }
      if (needleRef.current < 0) { needleRef.current = 0; dir.current = 1 }
      setNeedle(needleRef.current)
      raf.current = requestAnimationFrame(loop)
    }
    raf.current = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf.current)
  }, [stage, round])

  useEffect(() => {
    if (stage !== 'play') return
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      e.preventDefault()
      const n = needleRef.current
      const d = Math.abs(n - zone.c)
      const half = zone.w / 2
      const score = d <= half ? 100 - (d / half) * 35 : Math.max(0, 45 - d * 90)
      sfx.pick()
      const next = [...hits, score]
      setHits(next)
      if (next.length >= ROUNDS) {
        const q = Math.round(next.reduce((a, b) => a + b, 0) / next.length)
        setStage('done')
        sfx.success()
        setTimeout(() => {
          net.sendAction('forge', { painting: chosen, quality: q })
          setForgeOpen(false)
          pushToast(`Forgery produced — ${q}% match`, 'good')
        }, 700)
      } else {
        setRound(r => r + 1)
        setZone({ c: 0.18 + Math.random() * 0.64, w: 0.16 })
        needleRef.current = Math.random() > 0.5 ? 0 : 1
        speed.current = 0.85 + next.length * 0.28
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [stage, zone, hits, chosen])

  function start() {
    if (!chosen) { pushToast('Photograph something first', 'warn'); return }
    setStage('play')
    setRound(0)
    setHits([])
    setZone({ c: 0.18 + Math.random() * 0.64, w: 0.16 })
    needleRef.current = 0
    dir.current = 1
    speed.current = 0.85
    sfx.forge()
  }

  const avg = hits.length ? Math.round(hits.reduce((a, b) => a + b, 0) / hits.length) : 0

  return (
    <div className="modal-back" onClick={() => setForgeOpen(false)}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-kicker">Conservation table</div>
        <h3>Forge a copy</h3>
        {options.length === 0 && <p className="dim">You have no photographs left to forge. Photograph another work first.</p>}
        {stage === 'pick' && options.length > 0 && (
          <>
            <p className="dim">Choose the work you photographed.</p>
            <div className="picklist">
              {options.map((p: any) => (
                <button key={p.id} className={'pick' + (chosen === p.id ? ' on' : '')} onClick={() => { setChosen(p.id); sfx.click() }}>
                  <b>{p.title}</b><span>{p.artist} · {p.value} pts</span>
                </button>
              ))}
            </div>
            <button className="btn primary big" onClick={start}>Start forging</button>
          </>
        )}
        {stage === 'play' && (
          <>
            <p className="dim">Stop the needle inside the gold band. Three passes. Cleaner strokes make a better fake.</p>
            <div className="qte">
              <div className="qte-zone" style={{ left: `${(zone.c - zone.w / 2) * 100}%`, width: `${zone.w * 100}%` }} />
              <div className="qte-needle" style={{ left: `${needle * 100}%` }} />
            </div>
            <div className="qte-meta">
              <span>Pass {Math.min(round + 1, ROUNDS)} / {ROUNDS}</span>
              <span>{hits.map(h => `${Math.round(h)}%`).join(' · ')}</span>
            </div>
            <p className="dim center">press SPACE</p>
          </>
        )}
        {stage === 'done' && (
          <>
            <div className="qte-result">{avg}%<span>match</span></div>
            <p className="dim center">Forgery produced. Hang it where the original belongs.</p>
          </>
        )}
      </div>
    </div>
  )
}
