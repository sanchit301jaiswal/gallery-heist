// The gate: on the DEPLOYED bundle, can one person start a match and see the world?
import puppeteer from 'puppeteer-core'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const URL = 'https://sanchit301jaiswal.github.io/gallery-heist/'
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1280,800','--mute-audio'] })
const page = await b.newPage(); page.setDefaultTimeout(25000)
await page.setViewport({ width: 1280, height: 800 })
const errs = []
page.on('pageerror', e => errs.push('pageerror: ' + e.message.slice(0, 160)))
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)) })
await page.evaluateOnNewDocument(() => localStorage.setItem('ggh_quality', 'medium'))
await page.goto(URL, { waitUntil: 'domcontentloaded' }); await sleep(4500)
const bundle = await page.evaluate(() => [...document.querySelectorAll('script')].map(s => (s.src || '').split('/').pop()).filter(Boolean))
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit', { delay: 20 })
await page.click('.btn.primary.big'); await sleep(5000)
const code = await page.$eval('.roomcode', el => el.textContent.trim()).catch(() => null)
const lobby = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 120))
const started = await page.evaluate(() => { const x = [...document.querySelectorAll('.btn')].find(b => b.textContent.includes('Start the heist')); if (x && !x.disabled) { x.click(); return true } return false })
await sleep(9000)
const state = await page.evaluate(() => ({ hud: !!document.querySelector('.hud'), state: window.__ggh?.snap?.state, players: window.__ggh?.snap?.players?.length, crowd: window.__ggh?.snap?.crowd?.count }))
await page.keyboard.down('s'); await sleep(900); await page.keyboard.up('s')
const pos = await page.evaluate(() => window.__dbg?.pos)
await page.screenshot({ path: '/downloads/shots/live-solo.png' })
console.log(JSON.stringify({ bundle, code, lobby, started, state, pos, errors: errs.slice(0, 3) }))
const ok = started && state.hud && state.state === 'playing' && state.players === 1 && errs.length === 0
console.log(ok ? 'PASS  solo entry works on the LIVE bundle' : 'FAIL')
await b.close(); process.exit(ok ? 0 : 1)
