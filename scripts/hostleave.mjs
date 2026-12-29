// The pilot killer check, on the live URL: two independent browser processes,
// host starts, host closes its tab, the survivor must land back on the menu with
// a message rather than sit on a frozen board.
import puppeteer from 'puppeteer-core'
const URL = process.argv[2] || 'https://sanchit301jaiswal.github.io/gallery-heist/'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const launch = () => puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1100,720','--mute-audio'] })
const errs = []
const A = await launch(); const a = await A.newPage(); a.setDefaultTimeout(20000)
a.on('pageerror', e => errs.push('A: ' + e.message.slice(0, 100)))
await a.setViewport({ width: 1100, height: 720 })
await a.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 }); await sleep(3000)
await a.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await a.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await a.click('.btn.primary.big'); await sleep(5000)
const code = await a.evaluate(() => document.querySelector('.roomcode')?.textContent?.trim() || '')
console.log('room:', code)
await a.evaluate(() => { const x = [...document.querySelectorAll('.btn')].find(y => y.textContent.includes('I am ready')); x && x.click() })

const B = await launch(); const b = await B.newPage(); b.setDefaultTimeout(20000)
b.on('pageerror', e => errs.push('B: ' + e.message.slice(0, 100)))
await b.setViewport({ width: 900, height: 700 })
await b.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 }); await sleep(3000)
await b.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await b.type('input[placeholder="e.g. Sanchit"]', 'Riya')
await b.click('input[placeholder="ABC123"]'); await b.type('input[placeholder="ABC123"]', code)
await b.evaluate(() => { const x = [...document.querySelectorAll('.btn')].find(y => y.textContent.trim() === 'Join'); x && x.click() })
await sleep(6000)
const joined = await b.evaluate(() => document.body.innerText.match(/\d\/8 players/)?.[0] || '')
console.log('second client lobby:', joined)
await b.evaluate(() => { const x = [...document.querySelectorAll('.btn')].find(y => y.textContent.includes('I am ready')); x && x.click() })
await sleep(2000)
await a.evaluate(() => { const x = [...document.querySelectorAll('.btn')].find(y => y.textContent.includes('Start the heist')); x && x.click() })
await sleep(6000)
const inGame = await b.evaluate(() => !!document.querySelector('.hud'))
console.log('survivor in game before the host leaves:', inGame)

// the host closes their tab, the way a real player does
await A.close()
await sleep(6000)
const after = await b.evaluate(() => ({
  menu: !!document.querySelector('input[placeholder="e.g. Sanchit"]'),
  hud: !!document.querySelector('.hud'),
  text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 160)
}))
console.log('after the host left:', JSON.stringify(after))
const ok = after.menu && !after.hud
console.log(ok ? 'PASS  the survivor is back on the menu, not stranded' : 'FAIL  the survivor is still on the frozen board')
console.log('errors:', errs.length ? JSON.stringify(errs.slice(0, 3)) : 'none')
await B.close()
process.exit(ok ? 0 : 1)
