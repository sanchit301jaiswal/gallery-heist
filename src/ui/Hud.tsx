import { useMemo } from 'react'
import { live, toasts, net } from '../store'
import { interaction } from '../game/interact'
import { fx } from '../game/fx'
// @ts-ignore
import { PAINTINGS, ROOMS, ESCAPE } from '../../shared/world.js'

function fmt(s: number) {
  const m = Math.floor(s / 60)
  const ss = Math.floor(s % 60)
  return `${m}:${ss.toString().padStart(2, '0')}`
}

export function Hud() {
  const snap = live.snap!
  const me = snap.players.find(p => p.id === live.myId)
  if (!me) return null
  const low = snap.timeLeft < 30
  const pct = Math.min(1, snap.scores.thieves / snap.target)
  const t = interaction.target

  return (
    <div className="hud">
      <div className="hud-top">
        <div className="score thief">
          <span className="s-label">Stolen</span>
          <span className="s-val">{snap.scores.thieves}<i>/{snap.target}</i></span>
          <div className="s-bar"><div style={{ width: `${pct * 100}%` }} /></div>
        </div>
        <div className={'timer' + (low ? ' low' : '')}>
          <span>{fmt(snap.timeLeft)}</span>
          <em>{low ? 'last moments' : 'on the clock'}</em>
        </div>
        <div className="score sec">
          <span className="s-label">Security</span>
          <span className="s-val">{snap.scores.security}</span>
          <div className="s-bar sec"><div style={{ width: `${Math.min(100, snap.scores.security * 2)}%` }} /></div>
        </div>
      </div>

      <div className="hud-left">
        <div className={'role ' + me.team}>
          <div className="role-name">{me.team === 'thief' ? 'THIEF' : 'SECURITY'}</div>
          <div className="role-sub">{me.team === 'thief' ? 'get the collection out' : 'keep the collection safe'}</div>
          {me.detained > 0 && <div className="detained">Detained · {me.detained.toFixed(0)}s</div>}
        </div>

        <div className="objectives">
          {me.team === 'thief' ? (
            <>
              <Obj done={me.photos > 0} text="Photograph a painting" />
              <Obj done={me.forgeries > 0} text="Forge it at a conservation table" />
              <Obj done={!!me.carrying} text="Swap the original" />
              <Obj done={me.stats.banked > 0} text="Carry it out through the EXIT" />
            </>
          ) : (
            <>
              <Obj done={me.stats.found > 0} text="Inspect a work and find a forgery" />
              <Obj done={me.stats.restored > 0} text="Rehang an original" />
              <Obj done={me.stats.arrests > 0} text="Arrest a suspect" />
              <Obj done={false} text="Keep the stolen value under target" />
            </>
          )}
        </div>

        <div className="inv">
          <div className="inv-row"><span>Photographs</span><b>{me.photos}</b></div>
          <div className="inv-row"><span>Forgeries ready</span><b>{me.forgeries}</b></div>
          {me.team === 'thief' && me.cover > 0 && (
            <div className="inv-row blend"><span>Blending in</span><b>{me.cover >= 3 ? '●●●' : me.cover >= 2 ? '●●' : '●'}</b></div>
          )}
          {me.carrying && <div className="carry">Carrying a stolen work. Get to the EXIT</div>}
        </div>
      </div>

      <div className="hud-right">
        <MiniMap />
        <div className="roster">
          {snap.players.map(p => (
            <div key={p.id} className={'rrow ' + p.team + (p.id === live.myId ? ' me' : '')}>
              <span className="dot" style={{ background: p.color }} />
              <span className="rn">{p.name}</span>
              <span className="rs">
                {me.team === 'security' && p.team === 'thief' && p.lit ? <i className="lit">●</i> : null}
                {p.team === 'thief' ? `${p.stats.value}` : `${p.stats.arrests}⚑`}
              </span>
            </div>
          ))}
        </div>
      </div>

      {t && (
        <div className="prompt">
          <div className="prompt-key">E</div>
          <div className="prompt-body">
            <div className="prompt-label">{t.label}</div>
            <div className="prompt-hint">{t.hint}</div>
            {interaction.active && (
              <div className="pbar"><div style={{ width: `${interaction.progress * 100}%` }} /></div>
            )}
          </div>
        </div>
      )}

      {me.carrying && !t && (
        <div className="prompt carry">
          <div className="prompt-body"><div className="prompt-label">Carry it to the EXIT</div>
            <div className="prompt-hint">the glowing circle in the South Gallery</div></div>
        </div>
      )}

      {me.team === 'thief' && me.lit && (
        <div className="spotted"><b>SPOTTED</b><span>get out of the light</span></div>
      )}

      <div className="reticle" data-on={t ? '1' : '0'} />

      <div className="fx-flash" style={{ opacity: Math.min(0.6, fx.flash * 0.6) }} />
      <div
        className="fx-pulse"
        style={{
          opacity: Math.max(
            Math.min(0.85, fx.pulse * 0.85),
            me.team === 'thief' ? Math.max(0, (me.suspicion - 30) / 100) * 0.75 : 0
          )
        }}
      />

      <div className="toasts">
        {toasts.map(x => <div key={x.id} className={'toast ' + x.tone}>{x.text}</div>)}
      </div>

      <div className="hud-foot">
        <span>{snap.code}</span>
        <span className="dim">WASD move · Shift sprint · E interact · F torch · Esc frees the mouse</span>
        <button className="link tiny" onClick={() => net.leaveRoom()}>leave</button>
      </div>
    </div>
  )
}

function Obj({ done, text }: { done: boolean; text: string }) {
  return <div className={'obj' + (done ? ' done' : '')}><span className="tick">{done ? '✓' : '○'}</span>{text}</div>
}

function MiniMap() {
  const snap = live.snap!
  const st = useMemo(() => {
    const m = new globalThis.Map<string, string>()
    for (const p of snap.paintings) m.set(p.id, p.state)
    return m
  }, [snap.paintings])
  const me = snap.players.find(p => p.id === live.myId)
  return (
    <svg className="map" viewBox="-29 -29 58 58">
      {ROOMS.map((r: any) => {
        const [x1, z1, x2, z2] = r.rect
        return <rect key={r.id} x={x1} y={z1} width={x2 - x1} height={z2 - z1}
          fill={r.id === 'atrium' ? '#1c1913' : '#171410'} stroke="#3a3327" strokeWidth="0.4" />
      })}
      <circle cx={ESCAPE.x} cy={ESCAPE.z} r={ESCAPE.r} fill="none" stroke="#38d9c0" strokeWidth="0.5" opacity="0.7" />
      {PAINTINGS.map((p: any) => {
        const s = st.get(p.id)
        const col = s === 'stolen' ? '#4a2020' : s === 'fake' ? '#c98a2a' : '#7d6a3f'
        return <circle key={p.id} cx={p.pos[0]} cy={p.pos[2]} r="0.9" fill={col} />
      })}
      {snap.players.map(p => (
        <circle key={p.id} cx={p.x} cy={p.z} r={p.id === live.myId ? 1.5 : 1.1}
          fill={p.color} stroke={p.id === live.myId ? '#fff' : '#000'} strokeWidth="0.35" />
      ))}
      {me && <circle cx={me.x} cy={me.z} r="2.6" fill="none" stroke="#fff" strokeWidth="0.3" opacity="0.5" />}
    </svg>
  )
}
