// One human, one browser: create a room, press start alone, and be in the world.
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
const page = await browser.newPage(); page.setDefaultTimeout(25000)
await page.setViewport({ width: 1280, height: 800 })
const errs = []
page.on('pageerror', e => errs.push('pageerror: ' + e.message.slice(0, 160)))
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)) })
await page.evaluateOnNewDocument(() => localStorage.setItem('ggh_quality', 'medium'))
await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' }); await sleep(2500)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big'); await sleep(4000)
const lobby = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 140))
console.log('lobby copy:', JSON.stringify(lobby))
const started = await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist')); if (b && !b.disabled) { b.click(); return true } return false })
console.log('start button accepted a solo click:', started)
await sleep(7000)
const state = await page.evaluate(() => ({ hud: !!document.querySelector('.hud'), state: window.__ggh?.snap?.state, players: window.__ggh?.snap?.players?.length, err: window.__ggh?.error || '', toasts: document.body.innerText.includes('at least two') }))
console.log('after start:', JSON.stringify(state))
await page.keyboard.down('s'); await sleep(900); await page.keyboard.up('s')
const pos = await page.evaluate(() => window.__dbg?.pos)
console.log('walked to:', JSON.stringify(pos))
await page.screenshot({ path: '/downloads/shots/solo-walkaround.png' })
console.log('errors:', JSON.stringify(errs.slice(0, 3)))
const ok = started && state.hud && state.state === 'playing' && state.players === 1 && !state.toasts
console.log(ok ? 'PASS  one player starts and walks the museum alone' : 'FAIL  solo entry did not work')
await browser.close(); srv.kill(); vite.kill(); process.exit(ok ? 0 : 1)
