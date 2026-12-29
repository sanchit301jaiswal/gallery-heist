import { useState } from 'react'
import { live, net, pushToast } from '../store'
import { sfx } from '../game/audio'

const COLORS = ['#c8553d', '#2f7d8c', '#8e6bbf', '#d9a441', '#4b8f5e', '#c2568f', '#5a6fb0', '#b4632a']

export function Lobby() {
  const snap = live.snap!
  const me = snap.players.find(p => p.id === live.myId)
  const isHost = snap.hostId === live.myId
  const [copied, setCopied] = useState(false)

  function copy() {
    navigator.clipboard?.writeText(snap.code)
    setCopied(true)
    sfx.click()
    setTimeout(() => setCopied(false), 1600)
  }

  const guards = snap.settings?.guards ?? 1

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
          <p>{snap.players.length}/8 players · match length {Math.round(snap.duration / 60)} min · steal {snap.target} paintings</p>
        </div>
        <div className="lobby-status">
          {isHost ? <span className="badge host">You are the host</span> : <span className="badge">Waiting for the host</span>}
        </div>
      </div>

      <div className="roster-card">
        <h3>In the room <span>{snap.players.length}</span></h3>
        <p className="roster-blurb">
          Roles and colours are dealt at random when the host starts, the way the gallery
          does it: you do not pick either, and nobody knows who is a thief until the round
          begins. With {guards} {guards === 1 ? 'guard' : 'guards'} set, everyone else is a
          thief. The host can re-roll the whole room or pin a role or a colour for anyone.
        </p>
        <div className="roster-rows">
          {snap.players.map(p => (
            <PlayerRow key={p.id} p={p} me={p.id === live.myId} host={isHost}
              onColor={(i) => net.setColor(i, p.id)} />
          ))}
        </div>
      </div>

      {me && (
        <div className="lobby-self">
          <div className="self-row">
            <span className="lbl">Your colour</span>
            <div className="swatches">
              <button className="swatch on" style={{ background: me.color }} disabled />
            </div>
          </div>
          <div className="self-row">
            {isHost && (
              <button className="btn" onClick={() => { net.randomise(); sfx.click() }}>Randomise roles &amp; colours</button>
            )}
            <button
              className={'btn ' + (me.ready ? 'good' : 'primary')}
              onClick={() => { net.setReady(!me.ready); sfx.click() }}
            >{me.ready ? 'Ready ✓' : 'I am ready'}</button>
            {isHost && (
              <button
                className="btn primary big"
                onClick={() => {
                  if (snap.players.length < 2) { pushToast('A heist needs at least two players', 'warn'); return }
                  net.startMatch()
                }}
              >Start the heist</button>
            )}
          </div>
        </div>
      )}

      {isHost && snap.settings && (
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
            <em>Guards</em>
            {[1, 2, 3].map(n => (
              <button key={n} className={'seg-btn' + (snap.settings.guards === n ? ' on' : '')}
                onClick={() => net.sendSettings({ guards: n })}>{n}</button>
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
        Share the six-character code. Everyone who joins is dealt a side at random, then the host starts.
        Six players or more is where it gets good. Two works too.
        {live.transport === 'peerjs' && (
          <span className="hostnote"> This build runs the match in the host's browser: if the host closes the tab, the match ends.</span>
        )}
      </div>
    </div>
  )
}

function PlayerRow({ p, me, host, onColor }: { p: any; me: boolean; host: boolean; onColor: (i: number) => void }) {
  return (
    <div className={'prow' + (me ? ' me' : '')}>
      <span className="dot" style={{ background: p.color }} />
      <span className="pname">{p.name}{me ? ' (you)' : ''}</span>
      {live.snap!.hostId === p.id && <span className="crown">host</span>}
      {host && (
        <span className="swatches tiny">
          {COLORS.map((c, i) => (
            <button
              key={c}
              className={'swatch' + (p.colorIndex === i ? ' on' : '')}
              style={{ background: c }}
              onClick={() => onColor(i)}
            />
          ))}
        </span>
      )}
      <span className={'ready' + (p.ready ? ' on' : '')}>{p.ready ? 'ready' : 'waiting'}</span>
    </div>
  )
}
