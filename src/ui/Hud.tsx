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
  const me = (snap.players || []).find(p => p.id === live.myId)
  const digits = live.priv?.digits || []
  if (!me) return null
  const low = snap.timeLeft < 30
  const t = interaction.target
  const thieves = snap.players.filter(p => p.team === 'thief')
  const jailed = thieves.filter(p => p.jailed).length

  return (
    <div className="hud">
      <div className="hud-top">
        <div className="score thief">
          <span className="s-label">Stolen</span>
          <span className="s-val">{snap.scores.thieves}<i>/{snap.target}</i></span>
        </div>
        <div className={'timer' + (low ? ' low' : '')}>
          <span>{fmt(snap.timeLeft)}</span>
          <em>{low ? 'last moments' : 'on the clock'}</em>
        </div>
        <div className="score sec">
          <span className="s-label">Thieves jailed</span>
          <span className="s-val">{jailed}<i>/{thieves.length}</i></span>
        </div>
      </div>

      <div className="hud-left">
        <div className={'role ' + me.team}>
          <div className="role-name">{me.team === 'thief' ? 'THIEF' : 'SECURITY'}</div>
          <div className="role-sub">
            {me.team === 'thief'
              ? `get ${snap.target} out through the exit`
              : 'jail every thief before the clock runs out'}
          </div>
          {me.team === 'security' && (
            <div className="arrests">
              <span>Arrests left</span>
              <b>{[0, 1, 2].map(i => (
                <i key={i} className={'cuff' + (i < me.arrestsLeft ? ' on' : '')} />
              ))}</b>
            </div>
          )}
          {me.jailed && (
            <div className="detained">
              In the cell. Work the lock, or wait for a teammate to open it.
            </div>
          )}
          {me.cell && <button className="btn tiny cellback" onClick={openCell}>Work the lock</button>}
          {!me.jailed && me.detained > 0 && (
            <div className="detained">Carried. A teammate can shoulder-charge the guard.</div>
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
        <div className="roster">
          {snap.players.map(p => (
            <div key={p.id} className={'rrow ' + p.team + (p.id === live.myId ? ' me' : '')}>
              <span className="dot" style={{ background: p.color }} />
              <span className="rn">{p.name}</span>
              <span className="ri">{(p.items || []).map(t => ITEM_TYPES[t]?.short).filter(Boolean).join('·')}</span>
              <span className="rs">
                {p.jailed ? 'cell' : p.team === 'thief' ? `${p.stats.banked} out` : `${p.stats.arrests}⚑`}
              </span>
            </div>
          ))}
        </div>
      </div>

      <ItemBar me={me} />

      {(me.team === 'thief' || digits.length > 0) && (
        <div className="codes">
          {[1, 2, 3].map(pos => {
            const d = digits.find(x => x.pos === pos)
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
