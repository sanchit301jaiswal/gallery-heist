import { useState } from 'react'
import { live, net, pushToast } from '../store'
import { sfx } from '../game/audio'

const COLORS = ['#c8553d', '#2f7d8c', '#8e6bbf', '#d9a441', '#4b8f5e', '#c2568f', '#5a6fb0', '#b4632a']

export function Lobby() {
  const snap = live.snap!
  const me = snap.players.find(p => p.id === live.myId)
  const isHost = snap.hostId === live.myId
  const [copied, setCopied] = useState(false)
  const thieves = snap.players.filter(p => p.team === 'thief')
  const sec = snap.players.filter(p => p.team === 'security')

  function copy() {
    navigator.clipboard?.writeText(snap.code)
    setCopied(true)
    sfx.click()
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="lobby">
      <div className="lobby-head">
        <div>
          <div className="kicker">Room code</div>
          <div className="roomcode" onClick={copy}>{snap.code}</div>
          <button className="link" onClick={copy}>{copied ? 'copied' : 'copy code'}</button>
        </div>
        <div className="lobby-title">
          <h2>The Great Gallery Heist</h2>
          <p>{snap.players.length}/8 players · match length {Math.round(snap.duration / 60)} min · target {snap.target} pts</p>
        </div>
        <div className="lobby-status">
          {isHost ? <span className="badge host">You are the host</span> : <span className="badge">Waiting for the host</span>}
        </div>
      </div>

      <div className="teams">
        <div className="team-col thief">
          <h3>Thieves <span>{thieves.length}</span></h3>
          <p className="team-blurb">Blend in. Photograph the collection, forge it at a conservation table, swap the original and carry it out through the EXIT.</p>
          {thieves.map(p => <PlayerRow key={p.id} p={p} me={p.id === live.myId} />)}
          {thieves.length === 0 && <div className="empty">nobody yet</div>}
        </div>
        <div className="team-col security">
          <h3>Security <span>{sec.length}</span></h3>
          <p className="team-blurb">Patrol the galleries. Watch for running, loitering and suspicious behaviour. Inspect the works and arrest anyone with enough evidence against them.</p>
          {sec.map(p => <PlayerRow key={p.id} p={p} me={p.id === live.myId} />)}
          {sec.length === 0 && <div className="empty">nobody yet</div>}
        </div>
      </div>

      {me && (
        <div className="lobby-self">
          <div className="self-row">
            <span className="lbl">Your team</span>
            <div className="seg">
              <button className={'seg-btn' + (me.team === 'thief' ? ' on' : '')} onClick={() => net.setTeam('thief')}>Thief</button>
              <button className={'seg-btn' + (me.team === 'security' ? ' on' : '')} onClick={() => net.setTeam('security')}>Security</button>
            </div>
          </div>
          <div className="self-row">
            <span className="lbl">Colour</span>
            <div className="swatches">
              {COLORS.map((c, i) => (
                <button
                  key={c}
                  className={'swatch' + (me.colorIndex === i ? ' on' : '')}
                  style={{ background: c }}
                  onClick={() => net.setColor(i)}
                />
              ))}
            </div>
          </div>
          <div className="self-row">
            <button
              className={'btn ' + (me.ready ? 'good' : 'primary')}
              onClick={() => { net.setReady(!me.ready); sfx.click() }}
            >{me.ready ? 'Ready ✓' : 'I am ready'}</button>
            {isHost && (
              <button
                className="btn primary big"
                onClick={() => {
                  if (thieves.length < 1 || sec.length < 1) { pushToast('Need at least one thief and one officer', 'warn'); return }
                  net.startMatch()
                }}
              >Start the heist</button>
            )}
          </div>
        </div>
      )}

      {me.id === (snap as any).hostId && snap.settings && (
        <div className="host-rules">
          <span className="lbl">Round rules</span>
          <div className="rule">
            <em>Paintings to steal</em>
            {[1, 2, 3, 4].map(n => (
              <button key={n} className={'seg-btn' + (snap.settings.paintings === n ? ' on' : '')}
                onClick={() => net.sendSettings({ paintings: n })}>{n}</button>
            ))}
          </div>
          <div className="rule">
            <em>Clock</em>
            {[3, 5, 7].map(n => (
              <button key={n} className={'seg-btn' + (snap.settings.minutes === n ? ' on' : '')}
                onClick={() => net.sendSettings({ minutes: n })}>{n}m</button>
            ))}
          </div>
          <div className="rule">
            <em>Cutting</em>
            {(['easy', 'hard'] as const).map(k => (
              <button key={k} className={'seg-btn' + (snap.settings.cutDifficulty === k ? ' on' : '')}
                onClick={() => net.sendSettings({ cutDifficulty: k })}>{k}</button>
            ))}
          </div>
        </div>
      )}

      <div className="controls-card">
        <div className="cc-title">Controls</div>
        <div className="cc-grid">
          <span><b>W A S D</b> move (relative to the camera)</span>
          <span><b>Mouse</b> look. Click once to capture the pointer</span>
          <span><b>Shift</b> sprint</span>
          <span><b>E</b> interact / hold to act</span>
          <span><b>Wheel</b> zoom the camera</span>
          <span><b>Esc</b> release the pointer</span>
        </div>
      </div>

      <div className="lobby-hint">
        Share the six-character code. Everyone who joins picks a team, then the host starts.
        Six players or more is where it gets good. Two works too.
        {live.transport === 'peerjs' && (
          <span className="hostnote"> This build runs the match in the host's browser: if the host closes the tab, the match ends.</span>
        )}
      </div>
    </div>
  )
}

function PlayerRow({ p, me }: { p: any; me: boolean }) {
  return (
    <div className={'prow' + (me ? ' me' : '')}>
      <span className="dot" style={{ background: p.color }} />
      <span className="pname">{p.name}{me ? ' (you)' : ''}</span>
      {live.snap!.hostId === p.id && <span className="crown">host</span>}
      <span className={'ready' + (p.ready ? ' on' : '')}>{p.ready ? 'ready' : 'waiting'}</span>
    </div>
  )
}
