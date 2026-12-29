// Walks the real character to fixed waypoints and shoots the room at the
// requested quality preset. Uses the live position, not blind key timings.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const Q = process.argv[2] || 'medium'
const URL = process.argv[3] || 'http://127.0.0.1:5173'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const pos = (page) => page.evaluate(() => window.__dbg?.pos)

async function walkTo(page, tx, tz, budget = 40000) {
  const t0 = Date.now()
  let last = null
  while (Date.now() - t0 < budget) {
    const p = await pos(page)
    if (!p) { await sleep(200); continue }
    last = p
    const dx = tx - p.x, dz = tz - p.z
    if (Math.hypot(dx, dz) < 1.2) return p
    const keys = []
    if (Math.abs(dz) > 0.5) keys.push(dz < 0 ? 'w' : 's')
    if (Math.abs(dx) > 0.5) keys.push(dx > 0 ? 'd' : 'a')
    if (!keys.length) return p
    for (const k of keys) await page.keyboard.down(k)
    await sleep(340)
    for (const k of keys) await page.keyboard.up(k)
    await sleep(110)
  }
  return last
}

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1440,900','--hide-scrollbars','--mute-audio'] })
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
await page.evaluateOnNewDocument((q) => { localStorage.setItem('ggh_quality', q); localStorage.removeItem('ggh_name') }, Q)
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0,300)))
await page.goto(URL, { waitUntil:'domcontentloaded' })
await sleep(2200)
await page.click('input[placeholder="e.g. Sanchit"]', {clickCount:3})
await page.type('input[placeholder="e.g. Sanchit"]','Sanchit')
await page.click('.btn.primary.big', { timeout: 90000 }); await sleep(1800)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
const bot = spawn('node', ['scripts/bot.mjs','--room',code,'--name','Riya','--team','security','--life','120000'], {stdio:'ignore'})
await sleep(2500)
await page.evaluate(()=>{const b=[...document.querySelectorAll('.btn')].find(x=>x.textContent.includes('I am ready'));b&&b.click()})
await sleep(300)
await page.evaluate(()=>{const b=[...document.querySelectorAll('.btn')].find(x=>x.textContent.includes('Start the heist'));b&&b.click()})
await sleep(5000)
console.log('started', JSON.stringify(await pos(page)))

console.log('to atrium door', JSON.stringify(await walkTo(page, 2.2, 6.2)))
await sleep(1800)
await page.screenshot({ path: `/downloads/shots/beauty-${Q}-atrium.png` })
console.log('shot atrium')

console.log('to north gallery', JSON.stringify(await walkTo(page, 2.2, -3)))
console.log('to painting wall', JSON.stringify(await walkTo(page, 0.4, -21)))
await sleep(2200)
await page.screenshot({ path: `/downloads/shots/beauty-${Q}-gallery.png` })
console.log('shot north gallery')
const st = await page.evaluate(()=>({ pos: window.__dbg?.pos, state: window.__ggh?.snap?.state, players: window.__ggh?.snap?.players.length }))
console.log(JSON.stringify(st))
await browser.close(); bot.kill(); process.exit(0)
