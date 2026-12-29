import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (url) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(url); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
await sleep(600)
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1180,760','--mute-audio'] })
const page = await browser.newPage()
await page.setViewport({ width: 1180, height: 760 })
const errs = []
page.on('pageerror', e => errs.push(e.message.slice(0,200)))
page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0,200)) })
await page.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality','low'); localStorage.removeItem('ggh_name') })
await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' })
await sleep(1800)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big'); await sleep(1600)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
const bot = spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Riya', '--team', 'security', '--life', '90000'], { stdio: 'ignore' })
await sleep(2200)
const card = await page.evaluate(() => {
  const el = document.querySelector('.controls-card')
  return { present: !!el, rows: el ? [...el.querySelectorAll('.cc-grid span')].map(s => s.textContent.trim()) : [] }
})
console.log('controls card:', JSON.stringify(card))
await page.screenshot({ path: '/downloads/shots/lobby-controls.png' })
console.log('console errors:', errs.length ? JSON.stringify(errs) : 'none')
bot.kill(); await browser.close(); srv.kill(); vite.kill()
process.exit(0)
