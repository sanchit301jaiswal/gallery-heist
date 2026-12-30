// One browser as the officer holding the torch, one independent node client as
// the thief walking at them. Proves the beam marks the thief on screen.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
await sleep(500)
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1200,760','--mute-audio'] })
const p = await browser.newPage(); p.setDefaultTimeout(15000)
await p.setViewport({ width: 1200, height: 760 })
const errs = []
p.on('pageerror', e => errs.push(e.message.slice(0, 120)))
p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 120)) })
await p.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality', 'medium') })
await p.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' }); await sleep(2500)
await p.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await p.type('input[placeholder="e.g. Sanchit"]', 'Omar')
await p.click('.btn.primary.big'); await sleep(4000)
const code = await p.$eval('.roomcode', el => el.textContent.trim())
console.log('room', code)
for (let i = 0; i < 5; i++) {
  await p.evaluate(() => { const b = [...document.querySelectorAll('.seg-btn')].find(x => x.textContent.trim() === 'Security'); b && b.click() })
  await sleep(700)
  const team = await p.evaluate(() => (window.__ggh?.snap?.players || []).find(x => x.name === 'Omar')?.team)
  console.log('team now', team)
  if (team === 'security') break
}
await p.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready')); b && b.click() })
const bot = spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Tia', '--team', 'thief', '--northOfCop', '-5', '--life', '90000'], { stdio: 'ignore' })
await sleep(3000)
await p.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist')); b && b.click() })
await sleep(4000)
await p.keyboard.down('f')
const st = () => p.evaluate(() => {
  const s = window.__ggh?.snap
  const me = s?.players.find(x => x.team === 'security')
  const th = s?.players.find(x => x.team === 'thief')
  const d = window.__dbg || {}
  return { me: me && { x: me.x, z: me.z }, th: th && { x: th.x, z: th.z, lit: !!th.lit, susp: th.suspicion }, aim: d.aim }
})
let s = await st()
console.log('t0', JSON.stringify(s))
for (let i = 0; i < 12; i++) {
  s = await st()
  if (!s.me || !s.th) { await sleep(500); continue }
  const dx = s.th.x - s.me.x, dz = s.th.z - s.me.z
  const d = Math.hypot(dx, dz) || 1
  const dot = ((s.aim?.x || 0) * dx + (s.aim?.z || 0) * dz) / d
  console.log('i' + i, 'dist', d.toFixed(1), 'dot', dot.toFixed(2), 'lit', s.th.lit, 'susp', s.th.susp)
  if (s.th.lit) break
  await sleep(900)
}
await sleep(1500)
s = await st()
await p.screenshot({ path: '/downloads/shots/torch-officer.png' })
console.log('FINAL lit:', s.th?.lit, 'susp', s.th?.susp, 'banner', await p.evaluate(() => !!document.querySelector('.spotted')))
console.log('errors:', errs.length ? JSON.stringify(errs.slice(0, 3)) : 'none')
await browser.close(); bot.kill(); srv.kill(); vite.kill(); process.exit(0)
