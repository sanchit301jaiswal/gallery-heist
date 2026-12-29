// Parity proof B: a real match on the static build, two players. Roles are
// dealt at random, the thief forges a fake, the guard examines it with E and
// reads the brushwork, then arrests, carries and locks up - and jailing the
// last thief is what ends the round for security.
import {
  serveDist, launch, shot, walkTo, holdE, promptText, toasts, snap, act, me,
  check, summary, sleep
} from './parity-lib.mjs'

const PORT = 8100
const URL = `http://127.0.0.1:${PORT}/`
const T0 = Date.now()
const mark = (what) => console.log(`   · ${what}  (${((Date.now() - T0) / 1000).toFixed(1)}s)`)

const server = await serveDist(PORT)
const watchdog = setTimeout(() => { console.log('WATCHDOG — proof B overran'); process.exit(2) }, 145000)

// two separate Chrome instances, the configuration the project's own e2e uses:
// three WebGL scenes in one 2 GB box is what kept killing earlier runs
const A = await launch('b-host', { width: 860, height: 560 })
const B = await launch('b-guest')

async function enter(p, name, code) {
  await p.goto(URL, { waitUntil: 'domcontentloaded' })
  await sleep(2000)
  await p.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
  await p.type('input[placeholder="e.g. Sanchit"]', name)
  if (code) {
    await p.type('input[placeholder="ABC123"]', code)
    await p.click('.joinrow .btn')
  } else {
    await p.click('.btn.primary.big')
  }
  await sleep(code ? 4000 : 3000)
}

await enter(A.p, 'Host')
const code = await A.p.$eval('.roomcode', el => el.textContent.trim()).catch(() => '')
check('host creates a room in the static build', /^[A-Z0-9]{6}$/.test(code), code)
await enter(B.p, 'Guard', code)
mark('lobby full')

const lobby = await A.p.evaluate(() => ({
  teamButtons: document.querySelectorAll('.self-row .seg-btn').length,
  text: document.querySelector('.roster-blurb')?.textContent || ''
}))
check('the lobby has no Thief/Security picker', lobby.teamButtons === 0)
check('the lobby says roles are dealt at random', /dealt at random/i.test(lobby.text))
await shot(A.p, '10-lobby-random-roles.png')

await A.p.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist')); b && b.click() })
await sleep(3000)
const s1 = await snap(A.p)
check('the match starts', s1?.state === 'playing', s1?.state)
check('two players deal one thief and one guard', s1?.deal?.thieves === 1 && s1?.deal?.guards === 1, JSON.stringify(s1?.deal))
mark('match started')

const teams = await A.p.evaluate(() => window.__ggh.snap.players.map(p => ({ id: p.id, team: p.team, name: p.name })))
const guardId = teams.find(t => t.team === 'security')?.id
const thiefId = teams.find(t => t.team === 'thief')?.id
const tabs = {}
for (const page of [A.p, B.p]) tabs[await page.evaluate(() => window.__ggh.myId)] = page
const guard = tabs[guardId], thief = tabs[thiefId]
check('one tab is the thief and the other the guard', !!guard && !!thief && guard !== thief,
  teams.map(t => `${t.name}:${t.team}`).join(', '))

const hud = await guard.evaluate(() => ({
  map: document.querySelectorAll('.map').length,
  objectives: document.querySelectorAll('.objectives').length,
  reticle: document.querySelectorAll('.reticle').length,
  bars: document.querySelectorAll('.s-bar').length,
  timer: document.querySelectorAll('.timer').length,
  arrests: document.querySelectorAll('.arrests').length
}))
check('the minimap, objectives, reticle and score bars are gone from the HUD',
  hud.map === 0 && hud.objectives === 0 && hud.reticle === 0 && hud.bars === 0, JSON.stringify(hud))
check('the clock and the arrest budget are still on screen', hud.timer === 1 && hud.arrests === 1)
await shot(guard, '11-hud-no-minimap.png')

// --- the thief forges a fake in the north gallery, beside the cell --------
const target = await A.p.evaluate(() => {
  const p = window.__ggh.paintings.find(x => x.pos[0] === -8.56 && x.pos[2] === -20)
  return { id: p.id, x: p.pos[0], z: p.pos[2] }
})
const at = { x: target.x + 1.4, z: target.z }
const bench = await A.p.evaluate(() => window.__ggh.benches.find(b => b.pos[1] === -14.2).pos)
const atBench = { x: bench[0], z: bench[1] + 1.6 }

check('the thief walks up to the painting', await walkTo(thief, at.x, at.z, { budget: 20000 }), JSON.stringify(await me(thief)))
mark('thief at the frame')
await act(thief, 'photo')
await walkTo(thief, atBench.x, atBench.z, { budget: 11000 })
await act(thief, 'forge', { painting: target.id, quality: 84 })
await walkTo(thief, at.x, at.z, { budget: 11000 })
await act(thief, 'cut')
await act(thief, 'tape')
mark('forgery hung')
const fake = await A.p.evaluate((id) => {
  const s = window.__ggh.snap.paintings.find(p => p.id === id)
  return { state: s.state, quality: s.fakeQuality }
}, target.id)
check('a forgery is hanging in the frame', fake.state === 'fake' && fake.quality === 84, JSON.stringify(fake))

// --- [E] EXAMINE THE PAINTING -------------------------------------------
check('the guard walks to the frame', await walkTo(guard, target.x + 1.5, target.z + 1.1, { budget: 16000 }), JSON.stringify(await me(guard)))
mark('guard at the frame')
const label = await promptText(guard)
check('the HUD offers [E] EXAMINE THE PAINTING', /EXAMINE THE PAINTING/i.test(label), label)
await shot(guard, '12-examine-prompt.png')
await holdE(guard, 2600)
const said = await toasts(guard)
check('examining a forgery reports the brushwork', said.some(t => /brushwork is wrong/i.test(t)), JSON.stringify(said))
await shot(guard, '13-examine-brushwork.png')
const seen = await A.p.evaluate((id) => window.__ggh.snap.paintings.find(p => p.id === id).fakeSeenBy, target.id)
check('the guard who looked now knows that frame', Array.isArray(seen) && seen.includes(guardId), JSON.stringify(seen))

// --- arrest, carry, lock up: jailing the last thief ends it --------------
await thief.keyboard.down('Shift'); await thief.keyboard.down('w')
await sleep(700)
await thief.keyboard.up('w'); await thief.keyboard.up('Shift')
await sleep(400)
check('the guard is offered an arrest on the moving thief', /Arrest/i.test(await promptText(guard)), await promptText(guard))
await holdE(guard, 200)
const carried = await A.p.evaluate((id) => window.__ggh.snap.players.find(p => p.id === id), thiefId)
check('the arrest puts the thief over the guard shoulder', carried.detained > 0 && !carried.jailed, JSON.stringify({ detained: carried.detained, jailed: carried.jailed }))
mark('arrested')

check('the guard carries them to the cell', await walkTo(guard, 0, -24.5, { budget: 16000 }), JSON.stringify(await me(guard)))
await holdE(guard, 200)
await sleep(1200)
const locked = await A.p.evaluate((id) => window.__ggh.snap.players.find(p => p.id === id), thiefId)
check('the thief is locked in the cell', locked.jailed === true, JSON.stringify({ jailed: locked.jailed }))
await shot(thief, '14-thief-in-cell.png')

const s2 = await snap(A.p)
check('jailing the last thief wins the round for security', s2?.state === 'ended' && s2?.winner === 'security',
  JSON.stringify({ state: s2?.state, winner: s2?.winner }))
const res = await guard.evaluate(() => ({
  kicker: document.querySelector('.res-kicker')?.textContent?.trim() || '',
  h2: document.querySelector('.res-card h2')?.textContent?.trim() || '',
  score: document.querySelector('.res-score')?.textContent?.replace(/\s+/g, ' ').trim() || '',
  heads: [...document.querySelectorAll('.res-table thead th')].map(t => t.textContent.trim()).join('|')
}))
check('the results screen says security won', /Security wins/i.test(res.h2), res.h2)
check('the results are counts, not points', /of 1/.test(res.score) && !/pts|points/i.test(res.score), res.score)
check('the table has no points column', !/value|points/i.test(res.heads), res.heads)
await shot(guard, '15-security-wins.png')
mark('win screen')

console.log('\npage errors:', JSON.stringify(A.p.errs.concat(B.p.errs)))
summary()
clearTimeout(watchdog)
await A.b.close(); await B.b.close()
server.close()
process.exit(0)
