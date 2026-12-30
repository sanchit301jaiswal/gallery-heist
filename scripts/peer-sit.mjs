// Two real browser processes on the live URL: does sit reach the authority?
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const URL = 'http://127.0.0.1:5173/?static=1'
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
const launch = () => puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1000,650','--mute-audio'] })
const open = async (browser, name) => {
  const page = await browser.newPage(); page.setDefaultTimeout(25000)
  await page.setViewport({ width: 1000, height: 650 })
  const errs = []
  page.on('pageerror', e => errs.push(e.message.slice(0, 140)))
  await page.evaluateOnNewDocument(() => localStorage.setItem('ggh_quality', 'low'))
  await page.goto(URL, { waitUntil: 'domcontentloaded' })
  await sleep(3500)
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
// join with the code
await guest.page.type('input[placeholder="ABC123"]', code)
const joinBtn = await guest.page.evaluate(() => {
  const b = [...document.querySelectorAll('.btn')].find(x => /^join/i.test(x.textContent.trim()))
  if (b && !b.disabled) { b.click(); return true }
  return false
})
console.log('join clicked', joinBtn)
await sleep(6000)
const players = await guest.page.evaluate(() => window.__ggh?.snap?.players?.map(p => p.name) || [])
console.log('guest sees players', JSON.stringify(players))
for (const p of [host.page, guest.page]) {
  await p.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))?.click())
}
await sleep(1200)
await host.page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(6000)
console.log('guest in match:', await guest.page.evaluate(() => !!document.querySelector('.hud')))
const walkTo = async (page, tx, tz, budget = 55000) => {
  const pos = () => page.evaluate(() => window.__dbg?.pos)
  const d = p => (p ? Math.hypot(tx - p.x, tz - p.z) : 1e9)
  const t0 = Date.now()
  let cur = await pos()
  while (Date.now() - t0 < budget) {
    if (cur && d(cur) < 0.75) return cur
    // camera-relative movement: try each key briefly and keep whichever gets closer
    let best = null, bestD = d(cur)
    for (const k of ['w', 's', 'a', 'd']) {
      await page.keyboard.down(k); await sleep(180); await page.keyboard.up(k)
      const p = await pos()
      const dd = d(p)
      if (dd < bestD - 0.02) { bestD = dd; best = k; cur = p }
    }
    if (!best) {
      // boxed in or facing the wrong way: spin the camera and try again
      await page.mouse.move(500, 325); await page.mouse.down()
      await page.mouse.move(800, 325, { steps: 6 }); await page.mouse.up()
      await sleep(120)
    }
  }
  return null
}
const at = await walkTo(guest.page, -3.4, -17.2)
console.log('guest at', JSON.stringify(at))
await guest.page.keyboard.press('f')
await sleep(1400)
const own = await guest.page.evaluate(() => {
  const s = window.__ggh?.snap
  const me = s?.players.find(p => p.id === window.__ggh?.myId)
  return { posture: me?.posture, x: me?.x, z: me?.z, local: window.__dbg?.pos }
})
const seenByHost = await host.page.evaluate(() => {
  const s = window.__ggh?.snap
  const g = s?.players.find(p => p.name === 'Riya')
  return g ? { posture: g.posture, x: g.x, z: g.z } : null
})
console.log('guest sees itself:', JSON.stringify(own))
console.log('host sees the guest:', JSON.stringify(seenByHost))
const ok = own.posture === 'sit' && seenByHost?.posture === 'sit'
console.log(ok ? 'PASS  sit engages and the authority agrees' : 'FAIL  sit still does not take on live')
console.log('errors', JSON.stringify([...host.errs, ...guest.errs].slice(0, 4)))
await A.close(); await B.close(); vite.kill(); process.exit(0)
