import { useMemo } from 'react'
import { live, toasts, net, openCell } from '../store'
import { interaction, aim } from '../game/interact'
import { fx } from '../game/fx'
// @ts-ignore
import { PAINTINGS, ROOMS, VAN } from '../../shared/world.js'
import { ITEM_TYPES, SLOTS } from '../../shared/items.js'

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
          {me.team === 'security' && (
            <div className="arrests">
              <span>Arrests left</span>
              <b>{[0, 1, 2].map(i => (
                <i key={i} className={'cuff' + (i < me.arrestsLeft ? ' on' : '')} />
              ))}</b>
            </div>
          )}
          {me.detained > 0 && <div className="detained">Detained · {me.detained.toFixed(0)}s</div>}
          {me.cell && <button className="btn tiny cellback" onClick={openCell}>Work the lock</button>}
        </div>

        <div className="objectives">
          {me.team === 'thief' ? (
            <>
              <Obj done={me.photos > 0} text="Photograph a painting" />
              <Obj done={me.forgeries > 0} text="Paint the fake" />
              <Obj done={!!me.carrying} text="Cut the original out" />
              <Obj done={me.stats.banked > 0} text="Get the roll to the van" />
            </>
          ) : (
            <>
              <Obj done={me.stats.arrests > 0} text="Grab someone in the act" />
              <Obj done={false} text="Carry them to the cell" />
              <Obj done={false} text="Do not grab a visitor" />
              <Obj done={false} text="Keep the paintings in the frames" />
            </>
          )}
        </div>

        <div className="inv">
          <div className="inv-row"><span>Photographs</span><b>{me.photos}</b></div>
          <div className="inv-row"><span>Forgeries ready</span><b>{me.forgeries}</b></div>
          {me.team === 'thief' && me.exposed && (
            <div className="inv-row blend"><span>Drawing eyes</span><b>YES</b></div>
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
              <span className="ri">{(p.items || []).map(t => ITEM_TYPES[t]?.short).filter(Boolean).join('·')}</span>
              <span className="rs">
                {p.team === 'thief' ? `${p.stats.value}` : `${p.stats.arrests}⚑`}
              </span>
            </div>
          ))}
        </div>
      </div>

      <ItemBar me={me} />

      {(me.team === 'thief' || live.priv.digits.length > 0) && (
        <div className="codes">
          {[1, 2, 3].map(pos => {
            const d = live.priv.digits.find(x => x.pos === pos)
            return (
              <div key={pos} className={'code' + (d ? ' on' : '')}>
                <i>DIGIT {pos}</i>
                <b>{d ? d.digit : '?'}</b>
              </div>
            )
          })}
        </div>
      )}

      {t && (
        <div className="prompt">
          <div className={'prompt-key' + (t.kind === 'need' ? ' need' : '')}>{t.kind === 'need' ? '!' : 'E'}</div>
          <div className="prompt-body">
            <div className="prompt-label">{t.label}</div>
            <div className="prompt-hint">{t.hint}</div>
            {interaction.active && (
              <div className={'pbar' + (t.kind === 'throw' ? (aim.banked ? ' in' : ' out') : '')}>
                <div style={{ width: `${interaction.progress * 100}%` }} />
              </div>
            )}
            {t.kind === 'throw' && interaction.active && (
              <div className={'prompt-hint ' + (aim.banked ? 'good' : 'warn')}>
                {Math.round(aim.power * 100)}% power · {aim.banked ? 'goes in' : 'will miss'}
              </div>
            )}
          </div>
        </div>
      )}

      {me.carrying && !t && (
        <div className="prompt carry">
          <div className="prompt-body"><div className="prompt-label">Carry it to the van</div>
            <div className="prompt-hint">the white van at the south doorway</div></div>
        </div>
      )}

      <div className="reticle" data-on={t ? '1' : '0'} />

      <div className="fx-flash" style={{ opacity: Math.min(0.6, fx.flash * 0.6) }} />
      <div
        className="fx-pulse"
        style={{
          opacity: Math.max(
            Math.min(0.85, fx.pulse * 0.85),
            me.team === 'thief' && me.exposed ? 0.22 : 0
          )
        }}
      />

      {interaction.active && t?.kind === 'photo' && (
        <div className="viewfinder">
          <div className="vf-corner tl" /><div className="vf-corner tr" />
          <div className="vf-corner bl" /><div className="vf-corner br" />
          <div className="vf-frame" style={{ opacity: 0.25 + interaction.progress * 0.5 }} />
          <div className="vf-top"><span className="vf-rec">●</span> REC · {t.label.replace('Photograph the ', '')}</div>
          <div className="vf-bottom">
            <span>hold E to shoot</span>
            <span className="vf-bar"><i style={{ width: `${interaction.progress * 100}%` }} /></span>
          </div>
        </div>
      )}

      <div className="toasts">
        {toasts.map(x => <div key={x.id} className={'toast ' + x.tone}>{x.text}</div>)}
      </div>

      <div className="hud-foot">
        <span>{snap.code}</span>
        <span className="dim">WASD move · Shift sprint · E interact · Esc frees the mouse</span>
        <button className="link tiny" onClick={() => net.leaveRoom()}>leave</button>
      </div>
    </div>
  )
}

function ItemBar({ me }: { me: any }) {
  const slots = me.items || []
  const n = me.slots || SLOTS
  const roll = me.carrying
  return (
    <div className="itembar">
      <div className="slots">
        {Array.from({ length: n }).map((_, i) => {
          const type = slots[i]
          const def = type ? ITEM_TYPES[type] : null
          const isRoll = !type && roll && i === slots.length
          return (
            <div key={i} className={'slot' + (live.sel === i ? ' sel' : '') + (def || isRoll ? ' has' : '')}>
              <span className="slot-n">{i + 1}</span>
              <span className="slot-ico" style={{ color: def?.tone || '#ffd08a' }}>
                {def ? def.short : isRoll ? 'ROLL' : ''}
              </span>
              <span className="slot-name">{def ? def.name : isRoll ? 'Canvas Roll' : 'empty'}</span>
            </div>
          )
        })}
      </div>
      <div className="slot-hint">
        <b>1</b>–<b>3</b> select · <b>X</b> drop
        {slots.length === 0 && !roll ? ' · search the drawers for tools' : ''}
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
      <rect x={VAN.x - VAN.halfW} y={VAN.rear} width={VAN.halfW * 2} height={VAN.front - VAN.rear}
        fill="#1d3a36" stroke="#38d9c0" strokeWidth="0.6" opacity="0.9" />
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
