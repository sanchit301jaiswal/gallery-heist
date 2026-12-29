// One browser, one bot, HIGH/MEDIUM quality, walk into the atrium and shoot.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const Q = process.argv[2] || 'medium'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1440,900','--hide-scrollbars','--mute-audio'] })
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
await page.evaluateOnNewDocument((q) => { localStorage.setItem('ggh_quality', q); localStorage.removeItem('ggh_name') }, Q)
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0,300)))
await page.goto('http://127.0.0.1:5173', { waitUntil:'domcontentloaded' })
await sleep(2000)
await page.click('input[placeholder="e.g. Sanchit"]', {clickCount:3})
await page.type('input[placeholder="e.g. Sanchit"]','Sanchit')
await page.click('.btn.primary.big'); await sleep(1800)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
const bot = spawn('node', ['scripts/bot.mjs','--room',code,'--name','Riya','--team','security','--life','60000'], {stdio:'ignore'})
await sleep(2500)
await page.evaluate(()=>{const b=[...document.querySelectorAll('.btn')].find(x=>x.textContent.includes('I am ready'));b&&b.click()})
await sleep(300)
await page.evaluate(()=>{const b=[...document.querySelectorAll('.btn')].find(x=>x.textContent.includes('Start the heist'));b&&b.click()})
await sleep(5000)
console.log('started')
// walk north into the atrium, then on into the north gallery
for (let i = 0; i < 8; i++) {
  await page.keyboard.down('w'); await sleep(2500); await page.keyboard.up('w')
  await sleep(400)
  const pos = await page.evaluate(() => window.__dbg?.pos)
  console.log('pos', JSON.stringify(pos))
  if (pos && pos.z < -16) break
}
await sleep(2000)
await page.screenshot({ path: '/downloads/shots/beauty-atrium.png' })
console.log('shot atrium')
// look right a little by dragging? pointer lock not available; just shoot again after moving east
await page.keyboard.down('d'); await sleep(1600); await page.keyboard.up('d')
await sleep(2500)
await page.screenshot({ path: '/downloads/shots/beauty-gallery.png' })
const st = await page.evaluate(()=>({ pos: window.__dbg?.pos, frames: window.__dbg?.frames, snap: window.__ggh?.snap?.state }))
console.log(JSON.stringify(st))
await browser.close(); bot.kill(); process.exit(0)
