import { useEffect, useMemo, useState } from 'react'
import { useStore } from './useStore'
import { live, net, ui, clearError } from './store'
import { Scene } from './game/Scene'
import { Menu } from './ui/Menu'
import { Lobby } from './ui/Lobby'
import { Hud } from './ui/Hud'
import { Results } from './ui/Results'
import { ForgeScreen } from './ui/ForgeScreen'
import { CutOverlay } from './ui/Cut'
import { CellPuzzle } from './ui/CellPuzzle'
import { loadQuality, type QualityName } from './game/quality'
import { initAudio, setAudioEnabled } from './game/audio'

export default function App() {
  useStore()
  const snap = live.snap
  const [quality, setQuality] = useState<QualityName>(loadQuality())
  const me = snap?.players.find(p => p.id === live.myId) || null

  useEffect(() => {
    const unlock = () => initAudio()
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => {
      const seat = sessionStorage.getItem('ggh_seat')
      if (seat && !live.myId) {
        try {
          const { code, id } = JSON.parse(seat)
          if (code && id) net.rejoinRoom(code, id)
        } catch {}
      }
    }, 700)
    return () => clearTimeout(t)
  }, [])

  const sig = useMemo(() => (snap ? snap.paintings.map(p => p.id + p.state + (p.exposed ? 1 : 0)).join(',') : ''), [snap])

  const phase = !snap || snap.state === 'empty' ? 'menu' : snap.state
  // the cell puzzle opens itself when security locks you up, and ESC EXIT puts
  // it away without losing the board
  const cellOpen = phase === 'playing' && !!me?.cell && ui.cellClosedAt !== me.cell.at
  const paused = ui.forgeOpen || ui.cutOpen || cellOpen

  return (
    <div className="app">
      <div className="grade" />
      <div className="vignette" />
      {phase === 'menu' && <Menu quality={quality} setQuality={setQuality} />}
      {phase === 'lobby' && <Lobby />}
      {(phase === 'playing' || phase === 'ended') && (
        <>
          <div className="stage">
            <Scene quality={quality} myTeam={me?.team || null} paintings={snap?.paintings || []} paused={paused} />
          </div>
          <Hud />
          {ui.forgeOpen && <ForgeScreen />}
          {ui.cutOpen && <CutOverlay />}
          {cellOpen && <CellPuzzle />}
          {phase === 'ended' && <Results />}
        </>
      )}
      {live.error && (
        <div className="errbar" onClick={clearError}>{live.error}</div>
      )}
      {live.status === 'disconnected' && phase !== 'menu' && (
        <div className="disconnect">Connection lost. Reconnecting…</div>
      )}
    </div>
  )
}
