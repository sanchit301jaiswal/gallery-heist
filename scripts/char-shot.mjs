// Character close-ups: start a match, pull the camera in, shoot the thief, the
// officer and the crowd.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const Q = process.argv[2] || 'high'
const URL = process.argv[3] || 'http://127.0.0.1:3001'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1440,900','--hide-scrollbars','--mute-audio'] })
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
await page.evaluateOnNewDocument((q) => { localStorage.setItem('ggh_quality', q); localStorage.removeItem('ggh_name') }, Q)
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0,300)))
await page.goto(URL, { waitUntil: 'domcontentloaded' })
await sleep(2200)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3, timeout: 90000 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big', { timeout: 90000 }); await sleep(1700)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
const bot = spawn('node', ['scripts/bot.mjs','--room',code,'--name','Riya','--team','security','--life','120000'], { stdio: 'ignore' })
await sleep(2400)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready')); b && b.click() })
await sleep(300)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist')); b && b.click() })
await sleep(5000)
// pull the camera in and orbit a little so we see the character, not the back of the head
await page.evaluate(() => { window.__input.dist = 3.6; window.__input.pitch = 0.12; window.__input.yaw = 2.6 })
await sleep(2500)
await page.screenshot({ path: `/downloads/shots/chars-${Q}-a.png` })
console.log('shot a', JSON.stringify(await page.evaluate(() => window.__dbg?.pos)))
await page.evaluate(() => { window.__input.dist = 2.4; window.__input.pitch = 0.05; window.__input.yaw = 3.4 })
await sleep(2000)
await page.screenshot({ path: `/downloads/shots/chars-${Q}-b.png` })
console.log('shot b')
// walk so the walk cycle is visible
await page.keyboard.down('w'); await sleep(1200)
await page.evaluate(() => { window.__input.yaw = 4.2 })
await page.screenshot({ path: `/downloads/shots/chars-${Q}-walk.png` })
await page.keyboard.up('w')
console.log('shot walk')
const npcs = await page.evaluate(() => window.__ggh.snap.npcs.length)
console.log('npcs in the match:', npcs)
await browser.close(); bot.kill(); process.exit(0)
