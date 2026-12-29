import { useState } from 'react'
import { live, net, pushToast } from '../store'
import { QUALITY, type QualityName, saveQuality } from '../game/quality'
import { setAudioEnabled, sfx } from '../game/audio'

export function Menu({ quality, setQuality }: { quality: QualityName; setQuality: (q: QualityName) => void }) {
  const [name, setName] = useState(localStorage.getItem('ggh_name') || '')
  const [code, setCode] = useState('')
  const [sound, setSound] = useState(true)
  const [joining, setJoining] = useState(false)

  const ready = name.trim().length > 0

  function create() {
    if (!ready) { pushToast('Pick a name first', 'warn'); return }
    localStorage.setItem('ggh_name', name.trim())
    sfx.click()
    net.createRoom(name.trim())
  }
  function join() {
    if (!ready) { pushToast('Pick a name first', 'warn'); return }
    if (code.trim().length !== 6) { pushToast('Room codes are six characters', 'warn'); return }
    localStorage.setItem('ggh_name', name.trim())
    sfx.click()
    net.joinRoom(code.trim().toUpperCase(), name.trim())
  }

  return (
    <div className="menu">
      <div className="menu-bg" />
      <div className="menu-inner">
        <div className="brand">
          <div className="brand-kicker">A multiplayer museum heist</div>
          <h1>The Great<br /><span>Gallery Heist</span></h1>
          <p className="brand-sub">
            Two teams. One collection. Thieves photograph, forge and swap the works.
            Security patrols, inspects and makes arrests.
          </p>
        </div>

        <div className="panel menu-panel">
          <label className="field">
            <span>Your name</span>
            <input
              value={name}
              maxLength={16}
              placeholder="e.g. Sanchit"
              onChange={e => setName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') create() }}
            />
          </label>

          <button className="btn primary big" onClick={create} disabled={!ready}>
            Create a room
          </button>

          <div className="or"><span>or join with a code</span></div>

          <div className="joinrow">
            <input
              className="code-input"
              value={code}
              maxLength={6}
              placeholder="ABC123"
              onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              onKeyDown={e => { if (e.key === 'Enter') join() }}
            />
            <button className="btn" onClick={join} disabled={!ready || code.length !== 6}>Join</button>
          </div>

          <div className="row settings">
            <div className="seg">
              <span className="seg-label">Graphics</span>
              {(Object.keys(QUALITY) as QualityName[]).map(k => (
                <button
                  key={k}
                  className={'seg-btn' + (quality === k ? ' on' : '')}
                  onClick={() => { setQuality(k); saveQuality(k) }}
                >{k}</button>
              ))}
            </div>
            <button
              className={'toggle' + (sound ? ' on' : '')}
              onClick={() => { setSound(!sound); setAudioEnabled(!sound) }}
              title="Sound"
            >{sound ? 'Sound on' : 'Sound off'}</button>
          </div>
        </div>

        <div className="menu-foot">
          <div className="keys">
            <span><b>WASD</b> move</span>
            <span><b>Shift</b> run</span>
            <span><b>E</b> interact</span>
            <span><b>Mouse</b> look</span>
            <span><b>Wheel</b> zoom</span>
            <span><b>Esc</b> release cursor</span>
          </div>
          <div className="status">
            {live.status === 'connected' ? '● server online' : live.status === 'connecting' ? '○ connecting…' : '○ offline'}
            <span className="dim"> · {live.transport}</span>
          </div>
        </div>
      </div>
    </div>
  )
}
