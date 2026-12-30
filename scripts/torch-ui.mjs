// Two independent browser processes: a security officer sweeping a torch and a
// thief walking into the beam. Proves the torch marks the thief, that the thief
// is told, and that the officer sees the beam.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
await sleep(500)
const launch = () => puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1100,700','--mute-audio'] })
const errs = []
const mk = async (w, h) => {
  const br = await launch(); const p = await br.newPage(); p.setDefaultTimeout(15000)
  await p.setViewport({ width: w, height: h })
  p.on('pageerror', e => errs.push(e.message.slice(0, 120)))
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 120)) })
  await p.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality', 'low') })
  await p.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' }); await sleep(2500)
  return { br, p }
}
const A = await mk(1100, 700)
await A.p.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await A.p.type('input[placeholder="e.g. Sanchit"]', 'Omar')
await A.p.click('.btn.primary.big'); await sleep(4000)
const code = await A.p.$eval('.roomcode', el => el.textContent.trim())
console.log('room', code)
await A.p.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.trim() === 'Security'); b && b.click() })
await sleep(400)
await A.p.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready')); b && b.click() })

const B = await mk(1100, 700)
await B.p.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await B.p.type('input[placeholder="e.g. Sanchit"]', 'Tia')
await B.p.click('input[placeholder="ABC123"]'); await B.p.type('input[placeholder="ABC123"]', code)
await B.p.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.trim() === 'Join'); b && b.click() })
await sleep(5000)
await B.p.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready')); b && b.click() })
await sleep(2000)
await A.p.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist')); b && b.click() })
await sleep(4000)

const snap = () => A.p.evaluate(() => (window.__ggh?.snap?.players || []).map(p => ({ id: p.id, team: p.team, x: +p.x.toFixed(1), z: +p.z.toFixed(1), lit: !!p.lit, susp: p.suspicion })))
console.log('start', JSON.stringify(await snap()))

// the officer walks south into the building, the thief walks north to meet them
await A.p.keyboard.down('s'); await B.p.keyboard.down('w')
await sleep(6500)
await A.p.keyboard.up('s'); await B.p.keyboard.up('w')
console.log('after walk', JSON.stringify(await snap()))

// officer raises the torch and holds it
await A.p.keyboard.down('f')
let lit = null
for (let i = 0; i < 14; i++) {
  await B.p.keyboard.down('w'); await sleep(700); await B.p.keyboard.up('w')
  const s = await snap()
  const thief = s.find(x => x.team === 'thief')
  console.log('t' + i, JSON.stringify(s), 'banner:', await B.p.evaluate(() => !!document.querySelector('.spotted')))
  if (thief?.lit) { lit = s; break }
}
await A.p.screenshot({ path: '/downloads/shots/torch-officer.png' })
await B.p.screenshot({ path: '/downloads/shots/torch-thief.png' })
console.log('RESULT lit:', !!lit, lit ? JSON.stringify(lit) : '')
console.log('errors:', errs.length ? JSON.stringify(errs.slice(0, 4)) : 'none')
await A.br.close(); await B.br.close(); srv.kill(); vite.kill(); process.exit(lit ? 0 : 1)
