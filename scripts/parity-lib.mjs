// Shared helpers for the parity proofs: a static server for the built bundle,
// two or three real Chrome tabs, and a walker that routes through the museum's
// doorways the way a player has to.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.resolve(__dirname, '..', 'dist')
export const SHOTS = '/downloads/parity'
export const sleep = (ms) => new Promise(r => setTimeout(r, ms))

let pass = 0, fail = 0
export const results = []
export function check(name, ok, detail = '') {
  if (ok) { pass++; results.push({ name, ok }); console.log(`PASS  ${name}${detail ? '  — ' + detail : ''}`) }
  else { fail++; results.push({ name, ok }); console.log(`FAIL  ${name}${detail ? '  — ' + detail : ''}`) }
}
export function summary() { console.log(`\n${pass}/${pass + fail} checks passed`) }

export function serveDist(port) {
  const types = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp'
  }
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url || '/').split('?')[0])
    let file = path.join(DIST, rel)
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html')
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  })
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)))
}

export async function launchBrowser(tag = 'p') {
  return puppeteer.launch({
    executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader', '--window-size=1200,700', '--mute-audio',
      '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
      `--user-data-dir=/tmp/ggh-parity-${tag}-${Date.now()}`]
  })
}

export async function newTab(b, tag, { width = 700, height = 470 } = {}) {
  const p = await b.newPage()
  await p.setViewport({ width, height })
  await p.evaluateOnNewDocument(() => {
    localStorage.setItem('ggh_quality', 'low')
    localStorage.removeItem('ggh_name')
  })
  const errs = []
  p.on('pageerror', e => { errs.push(e.message.slice(0, 200)); console.log(`[${tag}][pageerror]`, e.message.slice(0, 200)) })
  p.on('framenavigated', f => { if (f === p.mainFrame()) console.log(`[${tag}][nav]`, f.url().slice(0, 80)) })
  p.on('console', m => { if (m.type() === 'error') { const t = m.text().slice(0, 200); if (!/favicon|peerjs|PeerJS|WebSocket/i.test(t)) console.log(`[${tag}][console]`, t) } })
  p.errs = errs
  p.tag = tag
  return { b, p }
}

export async function launch(tag, opts = {}) {
  const b = await launchBrowser(tag)
  return newTab(b, tag, opts)
}

export async function shot(p, name) {
  fs.mkdirSync(SHOTS, { recursive: true })
  const file = path.join(SHOTS, name)
  await p.screenshot({ path: file })
  return file
}

/* --------------------------------------------------------------- the museum */
// The building is a cross with one doorway per side and an open atrium in the
// middle, so a route is: my gallery's doorway, the atrium, their doorway.
const DOOR = { north: [0, -9], south: [0, 9], east: [9, 0], west: [-9, 0] }
function sector(x, z) {
  if (z < -9 && Math.abs(x) < 9) return 'north'
  if (z > 9 && Math.abs(x) < 9) return 'south'
  if (x > 9 && Math.abs(z) < 9) return 'east'
  if (x < -9 && Math.abs(z) < 9) return 'west'
  return 'atrium'
}
export function routeTo(x, z, tx, tz) {
  const a = sector(x, z), b = sector(tx, tz)
  const pts = []
  if (a !== 'atrium') pts.push(DOOR[a])
  if (a !== b || a === 'atrium' || b === 'atrium') pts.push([0, 0])
  if (b !== 'atrium') pts.push(DOOR[b])
  pts.push([tx, tz])
  return pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.4)
}

export async function me(p) {
  try {
    return await p.evaluate(() => {
      const s = window.__ggh?.snap
      const m = s?.players.find(x => x.id === window.__ggh.myId)
      return m ? { id: m.id, x: m.x, z: m.z, team: m.team, jailed: m.jailed, exposed: m.exposed, name: m.name } : null
    })
  } catch (e) {
    console.log(`[${p.tag}][me] tab gone: ${String(e.message).slice(0, 60)}`)
    return null
  }
}

async function aim(p, tx, tz) {
  await p.evaluate(({ tx, tz }) => {
    const s = window.__ggh.snap
    const m = s.players.find(x => x.id === window.__ggh.myId)
    // forwardFromYaw(yaw) = (-sin, -cos): point the camera at the target
    window.__input.yaw = Math.atan2(-(tx - m.x), -(tz - m.z))
  }, { tx, tz })
}

/** Walk to a point the way a player does: hold W, re-aim every poll. */
export async function walkTo(p, tx, tz, { run = true, tol = 1.0, budget = 22000 } = {}) {
  const start = Date.now()
  let here = await me(p)
  if (!here) return false
  const legs = routeTo(here.x, here.z, tx, tz)
  if (run) await p.keyboard.down('Shift')
  for (const [wx, wz] of legs) {
    let t0 = Date.now()
    while (Date.now() - t0 < 8000) {
      const h = await me(p)
      if (!h) break
      const d = Math.hypot(h.x - wx, h.z - wz)
      if (d < (wx === tx && wz === tz ? tol : 1.2)) break
      await aim(p, wx, wz)
      if (!p.__walking) { await p.keyboard.down('w'); p.__walking = true }
      await sleep(110)
      if (Date.now() - start > budget) break
    }
    if (Date.now() - start > budget) break
  }
  if (p.__walking) { await p.keyboard.up('w'); p.__walking = false }
  if (run) await p.keyboard.up('Shift')
  await sleep(180)
  const end = await me(p)
  return !!end && Math.hypot(end.x - tx, end.z - tz) < Math.max(tol, 1.6)
}

/** Hold E long enough for a held interaction (photo, examine, cut, tape). */
export async function holdE(p, ms = 2400) {
  await p.keyboard.down('e')
  await sleep(ms)
  await p.keyboard.up('e')
  await sleep(250)
}

export async function promptText(p) {
  return p.evaluate(() => {
    const el = document.querySelector('.prompt .prompt-label')
    return el ? el.textContent.trim() : ''
  })
}

export async function toasts(p) {
  return p.evaluate(() => [...document.querySelectorAll('.toasts .toast')].map(x => x.textContent.trim()))
}

export async function snap(p) {
  return p.evaluate(() => {
    const s = window.__ggh?.snap
    if (!s) return null
    return { state: s.state, winner: s.winner, deal: s.deal, target: s.target, scores: s.scores, timeLeft: s.timeLeft, settings: s.settings }
  })
}

export async function act(p, kind, payload = {}) {
  await p.evaluate(() => { window.__ggh.error = '' })
  await p.evaluate(({ kind, payload }) => window.__ggh.net.sendAction(kind, payload), { kind, payload })
  await sleep(600)
  const err = await p.evaluate(() => window.__ggh.error || '')
  if (err) console.log('   ! ' + kind + ' refused: ' + err)
  return err
}
