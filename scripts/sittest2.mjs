import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
await sleep(400)
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1000,650','--mute-audio'] })
const page = await browser.newPage(); page.setDefaultTimeout(20000)
await page.setViewport({ width: 1000, height: 650 })
const errs = []
page.on('pageerror', e => errs.push(e.message.slice(0, 140)))
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 140)) })
await page.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality', 'low') })
await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' }); await sleep(2200)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big'); await sleep(3200)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Riya', '--team', 'security', '--life', '400000'], { stdio: 'ignore' })
await sleep(2500)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))?.click())
await sleep(400)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(4500)
const walkTo = async (tx, tz, budget = 30000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < budget) {
    const p = await page.evaluate(() => window.__dbg?.pos)
    if (!p) { await sleep(200); continue }
    const dx = tx - p.x, dz = tz - p.z
    if (Math.hypot(dx, dz) < 0.8) return p
    const keys = []
    if (Math.abs(dz) > 0.35) keys.push(dz < 0 ? 'w' : 's')
    if (Math.abs(dx) > 0.35) keys.push(dx < 0 ? 'a' : 'd')
    for (const k of keys) await page.keyboard.down(k)
    await sleep(240)
    for (const k of keys) await page.keyboard.up(k)
  }
  return null
}
const sample = () => page.evaluate(() => {
  const s = window.__ggh?.snap
  const me = s?.players.find(p => p.id === window.__ggh?.myId)
  return { at: window.__dbg?.pos, client: window.__posture?.mode, seat: window.__posture?.seat?.id ?? null, server: me?.posture }
})
const benchSeats = await page.evaluate(() => {
  // seat anchors straight out of the shipped data, as the server sees them
  return null
})
for (const [name, tx, tz] of [['vb4', -4.0, 16.6], ['vb5', 4.0, 16.6], ['vb11', 1.1, -7.0]]) {
  const at = await walkTo(tx, tz, 32000)
  const before = await sample()
  await page.keyboard.press('f')
  const trace = []
  for (let i = 0; i < 12; i++) { await sleep(100); trace.push(await sample()) }
  const sits = trace.filter(t => t.client === 'sit').length
  const serverSits = trace.filter(t => t.server === 'sit').length
  console.log(name, 'arrived', JSON.stringify(at), 'before', JSON.stringify(before))
  console.log('  trace', JSON.stringify(trace.slice(0, 4)))
  console.log('  client sit samples', sits, '/12   server sit samples', serverSits, '/12')
  if (trace[trace.length - 1].client === 'sit') { await page.keyboard.press('f'); await sleep(400) }
}
console.log('errors:', errs.length ? JSON.stringify(errs.slice(0, 4)) : 'none')
await browser.close(); srv.kill(); vite.kill(); process.exit(0)
