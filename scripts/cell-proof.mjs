// Browser proof for the cell escape puzzle.
//
// Two independent Chrome processes, one real match: a thief gets grabbed in the
// act, carried to the cell at the north end and locked up; the puzzle appears on
// their screen; they refresh and get the same board back; they slide the pieces
// with real clicks until the picture is finished and the cell opens.
//
// Every rule still runs on the authority (the node room here, the host's room in
// the static build). Nothing in this script reaches into the room: it presses
// keys, clicks pieces and reads the snapshot the way a player's client does.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { solve } from './cell-solve.mjs'

const args = process.argv.slice(2)
const arg = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d }
const PORT = arg('port', '3011')
const URL = arg('url', `http://127.0.0.1:${PORT}`)
const OUT = arg('out', '/downloads/cell-proof')
fs.mkdirSync(OUT, { recursive: true })

const sleep = ms => new Promise(r => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
}
const watchdog = setTimeout(() => { console.log('WATCHDOG: proof ran too long'); process.exit(2) }, 210000)

// --- the room ---------------------------------------------------------------
let server = null
async function bootServer() {
  try {
    const r = await fetch(URL + '/healthz')
    if (r.ok) { console.log('server already up on', PORT); return }
  } catch {}
  server = spawn('node', ['server/index.js'], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'pipe'] })
  server.stdout.on('data', d => process.stdout.write('[server] ' + d))
  server.stderr.on('data', d => process.stderr.write('[server!] ' + d))
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(URL + '/healthz'); if (r.ok) { console.log('server up on', PORT); return } } catch {}
    await sleep(250)
  }
  throw new Error('server never came up')
}

// --- two players ------------------------------------------------------------
async function launch(label, width = 1024, height = 640) {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader', `--window-size=${width},${height}`, '--hide-scrollbars',
      '--mute-audio', `--user-data-dir=/tmp/ggh-cell-${label}-${Date.now()}`]
  })
  const page = await browser.newPage()
  page.setDefaultTimeout(15000)
  await page.setViewport({ width, height })
  // the software renderer in this container is slow: low quality keeps the
  // frame rate (and the socket heartbeat) healthy, and a stale seat must not
  // leak in from an earlier run
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('ggh_quality', 'low')
    sessionStorage.clear()
  })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()) })
  return { browser, page, errors, label }
}

const state = page => page.evaluate(() => {
  const g = window.__ggh
  const s = g && g.snap
  if (!s) return { phase: 'none', myId: '', status: g ? g.status : '', transport: '', me: null, players: [] }
  const me = s.players.find(p => p.id === g.myId)
  return {
    phase: s.state, myId: g.myId, status: g.status, transport: g.transport,
    me: {
      x: me.x, z: me.z, team: me.team, detained: me.detained, cell: me.cell,
      carryingPlayer: me.carryingPlayer, carriedBy: me.carriedBy, exposed: me.exposed
    },
    players: s.players.map(p => ({ id: p.id, name: p.name, team: p.team, x: p.x, z: p.z, detained: p.detained, cell: p.cell }))
  }
})

/**
 * Hold keys until the player stands near a point (the client sends what the keys
 * say; the room does the moving). The target can be a function, so an officer
 * can follow a player who is still walking.
 */
async function walkTo(page, target, { run = false, eps = 0.7, timeout = 20000, label = 'walk' } = {}) {
  await page.bringToFront()
  const started = Date.now()
  let lastLog = 0
  const held = new Set()
  const set = async want => {
    for (const k of [...held]) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k) }
    for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k) }
  }
  const deadline = Date.now() + timeout
  try {
    while (Date.now() < deadline) {
      const st = await state(page)
      const t = typeof target === 'function' ? await target() : target
      const dx = t.x - st.me.x, dz = t.z - st.me.z
      if (Date.now() - lastLog > 2500) {
        lastLog = Date.now()
        console.log(`[${label}] at ${st.me.x.toFixed(1)},${st.me.z.toFixed(1)} -> ${t.x.toFixed(1)},${t.z.toFixed(1)} (${Math.hypot(dx, dz).toFixed(1)}m)`)
      }
      if (Math.hypot(dx, dz) < eps) break
      const want = new Set()
      if (Math.abs(dx) > 0.45) want.add(dx > 0 ? 'd' : 'a')
      if (Math.abs(dz) > 0.45) want.add(dz > 0 ? 's' : 'w')
      if (run) want.add('Shift')
      if (!want.size) break
      await set(want)
      await sleep(70)
    }
  } finally {
    await set(new Set())
    console.log(`[${label}] done in ${((Date.now() - started) / 1000).toFixed(1)}s`)
  }
}

const shot = async (page, name) => {
  const p = `${OUT}/${name}.png`
  await page.screenshot({ path: p })
  console.log('shot', p)
  return p
}

const shots = []
const save = async (page, name) => { shots.push(await shot(page, name)) }

async function main() {
  await bootServer()

  const A = await launch('thief')
  const B = await launch('officer')
  const a = A.page, b = B.page

  // --- room ---------------------------------------------------------------
  await a.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(900)
  await a.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
  await a.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
  await a.click('.btn.primary.big')
  await sleep(1200)
  const code = await a.$eval('.roomcode', el => el.textContent.trim())
  check('room created', /^[A-Z0-9]{6}$/.test(code), code)

  await b.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(900)
  await b.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
  await b.type('input[placeholder="e.g. Sanchit"]', 'Riya')
  await b.click('input[placeholder="ABC123"]')
  await b.type('input[placeholder="ABC123"]', code)
  await b.click('.joinrow .btn')
  await sleep(1200)

  const pick = async (page, label) => {
    await page.evaluate(l => {
      const btn = [...document.querySelectorAll('.seg-btn')].find(x => x.textContent.trim() === l)
      if (btn) btn.click()
    }, label)
    await sleep(500)
  }
  const ready = async page => {
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.btn')].find(x => /I am ready|Ready/.test(x.textContent))
      if (btn) btn.click()
    })
    await sleep(400)
  }
  await pick(a, 'Thief')
  await pick(b, 'Security')
  await ready(a); await ready(b)
  await sleep(400)
  await a.evaluate(() => {
    const btn = [...document.querySelectorAll('.btn')].find(x => /Start the heist/.test(x.textContent))
    if (btn) btn.click()
  })
  await sleep(2000)

  const startA = await state(a), startB = await state(b)
  check('match started for both clients', startA.phase === 'playing' && startB.phase === 'playing',
    `${startA.phase}/${startB.phase}`)
  check('the thief is the thief and the officer is security',
    startA.me.team === 'thief' && startB.me.team === 'security',
    `${startA.me.team}/${startB.me.team}`)
  check('both clients hold a live connection', startA.status === 'connected' && startB.status === 'connected',
    `${startA.status}/${startB.status} over ${startA.transport}`)

  // --- the thief gets caught in the act -----------------------------------
  // running through the doorway into the north gallery is the tell, so the
  // thief runs the length of the north gallery and keeps running in place
  // against the far wall: exposed the whole time, and standing at the cell end
  // both players use the x=2 lane: the atrium plinth sits at x=0,z=-7.5 and the
  // doorways are only clear between x=-3 and x=3
  await walkTo(a, { x: 2.0, z: 12 }, { timeout: 8000, label: 'thief->lane' })
  await a.bringToFront()
  await a.keyboard.down('Shift'); await a.keyboard.down('w')
  await sleep(9000)
  const caught = (await state(a)).me
  check('the thief is visibly in the act (running)', caught.exposed === true, `exposed=${caught.exposed}`)
  check('the thief ran the length of the north gallery', caught.z < -20, `${caught.x},${caught.z}`)

  // the officer runs south to the doorway, then north to the thief
  await walkTo(b, { x: 2.0, z: -6 }, { run: true, timeout: 15000, label: 'officer->door' })
  await walkTo(b, { x: caught.x, z: caught.z + 2.0 }, { run: true, timeout: 15000, label: 'officer->thief' })
  await sleep(300)
  const nearB = await state(b), nearA = await state(a)
  const gap = Math.hypot(nearB.me.x - nearA.me.x, nearB.me.z - nearA.me.z)
  check('the officer is within grabbing range', gap < 3.0, `${gap.toFixed(2)}m`)

  await b.keyboard.press('e')            // press E on the arrest prompt
  await sleep(900)
  const arrested = await state(a)
  check('the thief is arrested and carried', arrested.me.detained > 0 && !!arrested.me.carriedBy,
    `${arrested.me.detained}s, carried by ${arrested.me.carriedBy}`)
  const carrying = (await state(b)).me.carryingPlayer
  check('the officer is carrying them', !!carrying, String(carrying))
  await a.keyboard.up('Shift'); await a.keyboard.up('w')
  await save(b, '01-officer-has-the-thief')

  // --- to the cell --------------------------------------------------------
  await walkTo(b, { x: 2.2, z: -24.6 }, { run: true, timeout: 25000, label: 'officer->cell' })
  await sleep(400)
  const atCell = await state(b)
  const dCell = Math.hypot(atCell.me.x - 0, atCell.me.z - (-24.5))
  check('the officer reached the cell', dCell < 3.4, `${dCell.toFixed(2)}m from the cell`)
  await b.keyboard.press('e')            // press E on "Lock them in the cell"
  await sleep(1200)

  const jailed = await state(a)
  check('the thief is locked in the cell', jailed.me.detained > 0 && Math.abs(jailed.me.x) < 0.2 && Math.abs(jailed.me.z + 24.5) < 0.2,
    `at ${jailed.me.x},${jailed.me.z}, ${jailed.me.detained}s`)
  check('the cell hands out a board', !!jailed.me.cell && jailed.me.cell.tiles.length === 16)
  check('the board starts at zero moves', jailed.me.cell && jailed.me.cell.moves === 0)

  const overlay = await a.evaluate(() => ({
    root: !!document.querySelector('.cell-root'),
    pieces: document.querySelectorAll('.cell-piece').length,
    slots: document.querySelectorAll('.cell-slot').length,
    title: document.querySelector('.cell-title')?.textContent || '',
    exit: !!document.querySelector('.cell-esc'),
    ref: !!document.querySelector('.cell-ref img'),
    hasImage: (document.querySelector('.cell-piece')?.style.backgroundImage || '').includes('data:image')
  }))
  check('the puzzle is on screen for the jailed player', overlay.root === true)
  check('the board is fifteen pieces and one empty slot', overlay.pieces === 15 && overlay.slots === 1,
    `${overlay.pieces} pieces, ${overlay.slots} slot`)
  check('the reference thumbnail and the exit control are there', overlay.ref && overlay.exit)
  check('the pieces are the painting, sliced', overlay.hasImage === true)
  await save(a, '02-cell-puzzle-appears')

  const board = jailed.me.cell.tiles.slice()
  const officerView = await state(b)
  const officerSees = officerView.players.find(p => p.team === 'thief')
  check('the officer sees the same board (one board, two clients)',
    !!officerSees.cell && officerSees.cell.tiles.join() === board.join(),
    officerSees.cell ? 'identical' : 'no board')

  // --- a refresh must not hand out a fresh board --------------------------
  await a.reload({ waitUntil: 'domcontentloaded', timeout: 60000 })
  // the page has to come back, reconnect and be handed its seat again
  let back = await state(a)
  for (let i = 0; i < 40 && (!back.me || back.phase !== 'playing'); i++) {
    await sleep(400)
    back = await state(a)
  }
  await sleep(600)
  check('a jailed player who refreshes is back in the same seat',
    back.phase === 'playing' && Math.abs(back.me.z + 24.5) < 1.0, `${back.me.x},${back.me.z}`)
  check('the refresh does not hand out a fresh board',
    !!back.me.cell && back.me.cell.tiles.join() === board.join(), back.me.cell ? 'same tiles' : 'no board')
  check('the refresh does not reset the move count', back.me.cell && back.me.cell.moves === jailed.me.cell.moves)
  check('the refresh does not give a free escape', back.me.detained > 0 && back.me.detained < 75,
    `${back.me.detained}s left`)
  const overlayBack = await a.evaluate(() => !!document.querySelector('.cell-root'))
  check('the puzzle comes back up after the refresh', overlayBack === true)
  await save(a, '03-after-refresh-same-board')

  // --- an illegal click does nothing --------------------------------------
  const blankNow = back.me.cell.blank
  const farSlot = [...Array(16).keys()].find(i =>
    Math.abs(Math.floor(i / 4) - Math.floor(blankNow / 4)) + Math.abs((i % 4) - (blankNow % 4)) > 1)
  await a.click(`.cell-piece[data-slot="${farSlot}"]`)
  await sleep(600)
  const afterBad = await state(a)
  check('clicking a piece that cannot slide changes nothing',
    afterBad.me.cell.moves === back.me.cell.moves, `moves ${afterBad.me.cell.moves}`)

  // --- ESC EXIT puts the board away, and it can be picked up again --------
  await a.keyboard.press('Escape')
  await sleep(500)
  const putAway = await a.evaluate(() => ({
    root: !!document.querySelector('.cell-root'),
    back: !!document.querySelector('.cellback')
  }))
  check('ESC EXIT puts the board away', putAway.root === false)
  check('the HUD offers the board back', putAway.back === true)
  await save(a, '04-esc-exit-board-put-away')
  await a.evaluate(() => document.querySelector('.cellback')?.click())
  await sleep(500)
  check('the board comes back', await a.evaluate(() => !!document.querySelector('.cell-root')))

  // --- finish the picture -------------------------------------------------
  const live = await state(a)
  const path = solve(live.me.cell.tiles)
  check('the board on screen is solvable', !!path, path ? `${path.length} slides` : 'no solution')

  let done = 0
  for (const slot of path) {
    await a.click(`.cell-piece[data-slot="${slot}"]`)
    done++
    await sleep(120)
    if (done === Math.round(path.length / 2)) await save(a, '05-half-solved')
  }
  await sleep(700)
  const freed = await state(a)
  check('finishing the picture releases the thief', freed.me.detained === 0, `${freed.me.detained}s`)
  check('the board is gone once it is finished', freed.me.cell === null)
  check('they are out of the cell', Math.hypot(freed.me.x, freed.me.z + 24.5) > 3.4, `${freed.me.x},${freed.me.z}`)
  const overlayGone = await a.evaluate(() => !!document.querySelector('.cell-root'))
  check('the puzzle closes itself', overlayGone === false)
  const toast = await a.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '))
  check('the game says what happened', /worked the lock loose/i.test(toast), toast.slice(0, 90))
  await save(a, '06-released-into-the-gallery')
  await save(b, '07-officer-sees-the-empty-cell')

  const events = await a.evaluate(() => window.__ggh.snap.players.length)
  check('both clients are still in the match', events === 2)

  console.log('\nerrors A:', A.errors.length ? A.errors.slice(0, 4) : 'none')
  console.log('errors B:', B.errors.length ? B.errors.slice(0, 4) : 'none')

  await A.browser.close(); await B.browser.close()
}

main().then(() => {
  clearTimeout(watchdog)
  const failed = results.filter(r => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  if (shots.length) console.log('screenshots:\n' + shots.join('\n'))
  if (server) server.kill()
  process.exit(failed.length ? 1 : 0)
}).catch(err => {
  clearTimeout(watchdog)
  console.error('PROOF FAILED:', err.message)
  if (server) server.kill()
  process.exit(2)
})
