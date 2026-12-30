// Fast smoke test: does the built game load, start a match and render, with no
// page errors? Used after integrating a new module.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const URL = process.argv[2] || 'http://127.0.0.1:3001'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const errs = []
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1024,640','--mute-audio'] })
const page = await browser.newPage()
await page.setViewport({ width: 1024, height: 640 })
await page.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality','medium'); localStorage.removeItem('ggh_name') })
page.on('pageerror', e => errs.push('pageerror: ' + e.message))
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()) })
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 45000 })
await sleep(2500)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Smoke')
await page.click('.btn.primary.big')
await sleep(2000)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
const bot = spawn('node', ['scripts/bot.mjs','--room',code,'--name','Riya','--team','security','--life','45000'], { stdio: 'ignore' })
await sleep(2500)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready')); b && b.click() })
await sleep(300)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist')); b && b.click() })
await sleep(6000)
const st = await page.evaluate(() => ({ state: window.__ggh?.snap?.state, players: window.__ggh?.snap?.players.length, npcs: window.__ggh?.snap?.npcs.length }))
await page.screenshot({ path: '/downloads/shots/smoke.png' })
console.log('state', JSON.stringify(st))
console.log('errors:', errs.length ? [...new Set(errs)].join(' | ') : 'none')
await browser.close(); bot.kill()
process.exit(errs.length || st.state !== 'playing' ? 1 : 0)
