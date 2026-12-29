// Parity proof A: random roles, the HUD with the invented mechanics gone, the
// [E] EXAMINE THE PAINTING verb against a real forgery, and a cell that does not
// open on its own after 25 seconds.
import {
  serveDist, launchBrowser, newTab, shot, walkTo, holdE, promptText, toasts, snap, act, me,
  check, summary, sleep
} from './parity-lib.mjs'

const PORT = 8099
const URL = `http://127.0.0.1:${PORT}/`
const T0 = Date.now()
const mark = (what) => console.log(`   · ${what}  (${((Date.now() - T0) / 1000).toFixed(1)}s)`)

const server = await serveDist(PORT)
const watchdog = setTimeout(() => { console.log('WATCHDOG — proof A overran'); process.exit(2) }, 150000)

// one browser, three tabs: three separate Chrome instances exhausted the box
const browser = await launchBrowser('a')
const A = await newTab(browser, 'host', { width: 900, height: 600 })
const B = await newTab(browser, 'guest')
const C = await newTab(browser, 'third')
mark('three browsers up')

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
await Promise.all([enter(B.p, 'Guest', code), enter(C.p, 'Third', code)])
mark('lobby full')

const roster = await A.p.evaluate(() => window.__ggh?.snap?.players.length)
check('all three players are in the same room', roster === 3, `${roster} players`)

const lobby = await A.p.evaluate(() => ({
  teamButtons: document.querySelectorAll('.self-row .seg-btn').length,
  text: document.querySelector('.roster-blurb')?.textContent || ''
}))
check('the lobby has no Thief/Security picker', lobby.teamButtons === 0, `${lobby.teamButtons} team buttons`)
check('the lobby says roles are dealt at random', /dealt at random/i.test(lobby.text), lobby.text.slice(0, 60))
await shot(A.p, '01-lobby-random-roles.png')

await A.p.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist')); b && b.click() })
await sleep(3000)
const s1 = await snap(A.p)
check('the match starts', s1?.state === 'playing', s1?.state)
check('three players deal two thieves and one guard',
  s1?.deal?.thieves === 2 && s1?.deal?.guards === 1, JSON.stringify(s1?.deal))
mark('match started')

const teams = await A.p.evaluate(() => window.__ggh.snap.players.map(p => ({ id: p.id, team: p.team, name: p.name })))
check('every player was given a side', teams.every(t => t.team === 'thief' || t.team === 'security'))

const guardId = teams.find(t => t.team === 'security')?.id
const thiefId = teams.find(t => t.team === 'thief')?.id
const tabs = {}
for (const [tab, page] of [['a', A.p], ['b', B.p], ['c', C.p]]) tabs[await page.evaluate(() => window.__ggh.myId)] = page
const guard = tabs[guardId], thief = tabs[thiefId]

// --- the HUD the audit asked for -----------------------------------------
const hud = await guard.evaluate(() => ({
  map: document.querySelectorAll('.map').length,
  objectives: document.querySelectorAll('.objectives').length,
  reticle: document.querySelectorAll('.reticle').length,
  bars: document.querySelectorAll('.s-bar').length,
  timer: document.querySelectorAll('.timer').length,
  arrests: document.querySelectorAll('.arrests').length,
  roster: document.querySelectorAll('.roster').length
}))
check('the minimap is gone from the HUD', hud.map === 0)
check('the objectives checklist is gone', hud.objectives === 0)
check('the reticle is gone', hud.reticle === 0)
check('the score bars are gone', hud.bars === 0)
check('the timer and the arrest budget are still there', hud.timer === 1 && hud.arrests === 1, JSON.stringify(hud))
check('the team roster stays', hud.roster === 1)
await shot(guard, '02-hud-no-minimap.png')

// --- the thief forges a fake in the north gallery, beside the cell --------
const target = await A.p.evaluate(() => {
  const p = window.__ggh.paintings.find(x => x.pos[0] === -8.56 && x.pos[2] === -20)
  return { id: p.id, x: p.pos[0], z: p.pos[2] }
})
const at = { x: target.x + 1.4, z: target.z }
const bench = await A.p.evaluate(() => window.__ggh.benches.find(b => b.pos[1] === -14.2).pos)
const atBench = { x: bench[0], z: bench[1] + 1.6 }

check('the thief walks up to the painting', await walkTo(thief, at.x, at.z, { budget: 18000 }), JSON.stringify(await me(thief)))
await act(thief, 'photo')
await walkTo(thief, atBench.x, atBench.z, { budget: 10000 })
await act(thief, 'forge', { painting: target.id, quality: 82 })
await walkTo(thief, at.x, at.z, { budget: 10000 })
await act(thief, 'cut')
await act(thief, 'tape')
mark('forgery hung')
const fake = await A.p.evaluate((id) => {
  const s = window.__ggh.snap.paintings.find(p => p.id === id)
  return { state: s.state, quality: s.fakeQuality, seen: s.fakeSeenBy }
}, target.id)
check('a forgery is hanging in the frame', fake.state === 'fake' && fake.quality === 82, JSON.stringify(fake))

// --- [E] EXAMINE THE PAINTING -------------------------------------------
// the guard's walk takes longer than the five-second tell, so by the time he
// arrives the thief is just another visitor
check('the guard walks to the frame', await walkTo(guard, target.x + 1.5, target.z + 1.1, { budget: 14000 }), JSON.stringify(await me(guard)))
mark('guard at the frame')
const label = await promptText(guard)
check('the HUD offers [E] EXAMINE THE PAINTING', /EXAMINE THE PAINTING/i.test(label), label)
await shot(guard, '03-examine-prompt.png')
await holdE(guard, 2600)
const said = await toasts(guard)
check('examining a forgery reports the brushwork', said.some(t => /brushwork is wrong/i.test(t)), JSON.stringify(said))
await shot(guard, '04-examine-brushwork.png')
const seen = await A.p.evaluate((id) => window.__ggh.snap.paintings.find(p => p.id === id).fakeSeenBy, target.id)
check('the guard who looked now knows that frame', Array.isArray(seen) && seen.includes(guardId), JSON.stringify(seen))
mark('examined')

// --- arrest, carry, lock up ---------------------------------------------
await thief.keyboard.down('Shift'); await thief.keyboard.down('w')
await sleep(700)
await thief.keyboard.up('w'); await thief.keyboard.up('Shift')
await sleep(400)
const arrestLabel = await promptText(guard)
check('the guard is offered an arrest on the moving thief', /Arrest/i.test(arrestLabel), arrestLabel)
await holdE(guard, 200)
const carried = await A.p.evaluate((id) => window.__ggh.snap.players.find(p => p.id === id), thiefId)
check('the arrest puts the thief over the guard shoulder', carried.detained > 0, JSON.stringify({ detained: carried.detained, jailed: carried.jailed }))
mark('arrested')

check('the guard carries them to the cell', await walkTo(guard, 0, -24.5, { budget: 16000 }), JSON.stringify(await me(guard)))
await holdE(guard, 200)
const locked = await A.p.evaluate((id) => window.__ggh.snap.players.find(p => p.id === id), thiefId)
check('the thief is locked in the cell', locked.jailed === true, JSON.stringify({ jailed: locked.jailed }))
await shot(thief, '05-thief-in-cell.png')
mark('locked up')

// the old rule let them out after 25 seconds
await sleep(26000)
const later = await A.p.evaluate((id) => window.__ggh.snap.players.find(p => p.id === id), thiefId)
check('26 seconds later the cell is still shut', later.jailed === true && later.detained > 0,
  JSON.stringify({ jailed: later.jailed, detained: later.detained }))
const cellHud = await thief.evaluate(() => ({
  text: document.querySelector('.detained')?.textContent?.trim() || '',
  countdown: /\d+s/.test(document.querySelector('.detained')?.textContent || '')
}))
check('the cell HUD explains it, with no countdown', /cell/i.test(cellHud.text) && !cellHud.countdown, cellHud.text)
await shot(thief, '06-cell-no-countdown.png')
mark('cell proof done')

const s2 = await snap(A.p)
check('the round is still running with a thief in the cell', s2?.state === 'playing', s2?.state)

console.log('\npage errors:', JSON.stringify(A.p.errs.concat(B.p.errs, C.p.errs)))
summary()
clearTimeout(watchdog)
await browser.close()
server.close()
process.exit(0)
