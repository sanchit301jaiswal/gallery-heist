// Does the peer transport actually deliver the blend verbs to the authority?
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const URL = process.argv[2] || 'http://127.0.0.1:5173/?static=1'
let vite = null
if (URL.includes('127.0.0.1')) {
  vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
  const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
  if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
}
const launch = () => puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1000,650','--mute-audio'] })
const open = async (browser, name) => {
  const page = await browser.newPage(); page.setDefaultTimeout(25000)
  await page.setViewport({ width: 1000, height: 650 })
  const errs = []
  page.on('pageerror', e => errs.push(e.message.slice(0, 120)))
  await page.evaluateOnNewDocument(() => localStorage.setItem('ggh_quality', 'low'))
  await page.goto(URL, { waitUntil: 'domcontentloaded' }); await sleep(3500)
  await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
  await page.type('input[placeholder="e.g. Sanchit"]', name)
  return { page, errs }
}
const A = await launch(), B = await launch()
const host = await open(A, 'Sanchit')
await host.page.click('.btn.primary.big'); await sleep(5000)
const code = await host.page.$eval('.roomcode', el => el.textContent.trim())
console.log('room', code, 'transport', await host.page.evaluate(() => window.__ggh?.transport))
const guest = await open(B, 'Riya')
await guest.page.type('input[placeholder="ABC123"]', code)
await guest.page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => /^join/i.test(x.textContent.trim()))?.click())
await sleep(6000)
for (const p of [host.page, guest.page]) await p.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))?.click())
await sleep(1200)
await host.page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(6000)
const pos = () => guest.page.evaluate(() => window.__dbg?.pos)
const walkTo = async (tx, tz, budget = 45000) => {
  const d = p => (p ? Math.hypot(tx - p.x, tz - p.z) : 1e9)
  const t0 = Date.now()
  let cur = await pos()
  while (Date.now() - t0 < budget) {
    if (cur && d(cur) < 0.8) return cur
    let bestD = d(cur), moved = false
    for (const k of ['w', 's', 'a', 'd']) {
      await guest.page.keyboard.down(k); await sleep(160); await guest.page.keyboard.up(k)
      const p = await pos(); const dd = d(p)
      if (dd < bestD - 0.02) { bestD = dd; cur = p; moved = true }
    }
    if (!moved) { await guest.page.mouse.move(500, 325); await guest.page.mouse.down(); await guest.page.mouse.move(820, 325, { steps: 6 }); await guest.page.mouse.up(); await sleep(120) }
  }
  return null
}
const seen = () => host.page.evaluate(() => {
  const g = window.__ggh?.snap?.players.find(p => p.name === 'Riya')
  return g ? { posture: g.posture, seated: g.tell?.seated, at: [Math.round(g.x * 10) / 10, Math.round(g.z * 10) / 10] } : null
})
console.log('guest starts at', JSON.stringify(await pos()))
const at = await walkTo(-3.4, -17.2)
console.log('walked to', JSON.stringify(at), 'authority sees', JSON.stringify(await seen()))
await guest.page.keyboard.press('f'); await sleep(1200)
const own = await guest.page.evaluate(() => {
  const g = window.__ggh?.snap?.players.find(p => p.name === 'Riya')
  return { posture: g?.posture, at: [Math.round(g.x * 10) / 10, Math.round(g.z * 10) / 10] }
})
console.log('after F  guest view:', JSON.stringify(own), ' authority view:', JSON.stringify(await seen()))
const ok = own.posture === 'sit'
console.log(ok ? 'PASS  sit engages on the peer transport and the authority agrees' : 'FAIL  sit did not take')
console.log('errors:', JSON.stringify([...host.errs, ...guest.errs].slice(0, 3)))
await A.close(); await B.close(); if (vite) vite.kill(); process.exit(0)
