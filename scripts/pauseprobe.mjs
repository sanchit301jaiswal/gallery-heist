// Does the 3D loop stop while an overlay is up, and does it come back cleanly?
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
await page.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality', 'low') })
await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' }); await sleep(2200)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big'); await sleep(3200)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Riya', '--team', 'security', '--life', '300000'], { stdio: 'ignore' })
await sleep(2500)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))?.click())
await sleep(400)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(5000)
console.log('scene present:', await page.evaluate(() => typeof window.__dbg?.frames))
const frames = () => page.evaluate(async () => {
  const a = window.__dbg?.frames ?? -1
  await new Promise(r => setTimeout(r, 1500))
  return { from: a, to: window.__dbg?.frames ?? -1 }
})
const playing = await frames()
console.log('frames in 1.5s while playing:', JSON.stringify(playing))
const clock = () => page.evaluate(() => window.__ggh?.snap?.timeLeft ?? null)
const c1 = await clock()
await page.evaluate(() => window.__ggh.setForgeOpen(true)); await sleep(300)
const forge = await frames()
const overlay = await page.evaluate(() => !!document.querySelector('.forge-root'))
console.log('forge overlay mounted:', overlay, 'frames in 1.5s with forge open:', JSON.stringify(forge))
const c2 = await clock()
await page.evaluate(() => window.__ggh.setForgeOpen(false)); await sleep(300)
const after = await frames()
const c3 = await clock()
console.log('frames in 1.5s after closing:', JSON.stringify(after))
console.log('clock before/at-forge/after:', c1, c2, c3, 'errors:', errs.length ? JSON.stringify(errs.slice(0,3)) : 'none')
const pass = forge.to - forge.from === 0 && after.to - after.from > 3 && playing.to - playing.from > 3
console.log(pass ? 'PASS  render loop parks under the overlay and resumes' : 'FAIL  render loop did not park')
await browser.close(); srv.kill(); vite.kill(); process.exit(0)
