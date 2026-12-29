import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
await sleep(500)
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1180,760','--mute-audio'] })
const page = await browser.newPage()
await page.setViewport({ width: 1180, height: 760 })
const errs = []
page.on('pageerror', e => errs.push(e.message.slice(0,200)))
page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0,200)) })
await page.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality','medium'); localStorage.removeItem('ggh_name') })
await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' })
await sleep(1800)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big'); await sleep(1600)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
const bot = spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Riya', '--team', 'security', '--life', '120000'], { stdio: 'ignore' })
await sleep(2200)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready')); b && b.click() })
await sleep(300)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist')); b && b.click() })
await sleep(5000)
// walk a few steps so the shot is a real in-game frame, not the spawn
await page.keyboard.down('w'); await sleep(1500); await page.keyboard.up('w')
await sleep(600)
const hud = await page.evaluate(() => ({
  hint: [...document.querySelectorAll('.hud span, .hud div')].map(e => e.textContent.trim()).filter(t => t.includes('sprint') || t.includes('interact')).slice(0,3),
  pos: window.__dbg?.pos,
}))
console.log('hud hint:', JSON.stringify(hud))
await page.screenshot({ path: '/downloads/shots/hud-controls.png' })
console.log('console errors:', errs.length ? JSON.stringify(errs) : 'none')
bot.kill(); await browser.close(); srv.kill(); vite.kill()
process.exit(0)
