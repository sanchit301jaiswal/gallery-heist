// The end screen: does it say who won, why, and offer a rematch?
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
await sleep(500)
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1280,800','--mute-audio'] })
const page = await browser.newPage(); page.setDefaultTimeout(30000)
await page.setViewport({ width: 1280, height: 800 })
const errs = []
page.on('pageerror', e => errs.push('pageerror: ' + e.message.slice(0, 160)))
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)) })
await page.evaluateOnNewDocument(() => localStorage.setItem('ggh_quality', 'low'))
await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' }); await sleep(2500)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big'); await sleep(3500)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Riya', '--team', 'security', '--life', '400000'], { stdio: 'ignore' })
await sleep(2500)

// three minutes is the shortest clock the lobby offers
await page.evaluate(() => [...document.querySelectorAll('.seg-btn')].find(b => b.textContent.trim() === '3m')?.click())
await sleep(800)
console.log('duration now', await page.evaluate(() => window.__ggh?.snap?.duration))
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))?.click())
await sleep(500)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(3000)
console.log('match running:', await page.evaluate(() => window.__ggh?.snap?.state), 'duration', await page.evaluate(() => window.__ggh?.snap?.duration))
// the clock ends it
for (let i = 0; i < 120; i++) {
  const st = await page.evaluate(() => window.__ggh?.snap?.state)
  if (st === 'ended') break
  await sleep(2000)
}
const res = await page.evaluate(() => ({
  state: window.__ggh?.snap?.state,
  winner: window.__ggh?.snap?.winner,
  reason: window.__ggh?.snap?.endReason,
  text: document.querySelector('.results')?.innerText.replace(/\s+/g, ' ').slice(0, 300) || 'NO RESULTS SCREEN',
  rematch: !!document.querySelector('.results .btn')
}))
console.log(JSON.stringify(res, null, 1))
await page.screenshot({ path: '/downloads/shots/end-screen.png' })
console.log('errors:', JSON.stringify(errs.slice(0, 3)))
const ok = res.state === 'ended' && !!res.winner && !!res.reason && res.text.includes('clock ran out') && res.rematch
console.log(ok ? 'PASS  the end screen names the winner, says why, and offers a rematch' : 'FAIL')
await browser.close(); srv.kill(); vite.kill(); process.exit(ok ? 0 : 1)
