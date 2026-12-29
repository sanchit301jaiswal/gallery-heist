// Does the peer transport actually deliver the blend verbs to the authority?
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const URL = process.argv[2] || 'http://127.0.0.1:5173/?static=1'
let vite = null
if (URL.includes('127.0.0.1')) {
  vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
  const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
  if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
}
const launch = () => puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1000,650','--mute-audio'] })
const open = async (browser, name) => {
  const page = await browser.newPage(); page.setDefaultTimeout(25000)
  await page.setViewport({ width: 1000, height: 650 })
  const errs = []
  page.on('pageerror', e => errs.push(e.message.slice(0, 120)))
  await page.evaluateOnNewDocument(() => localStorage.setItem('ggh_quality', 'low'))
  await page.goto(URL, { waitUntil: 'domcontentloaded' }); await sleep(3500)
  await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
  await page.type('input[placeholder="e.g. Sanchit"]', name)
  return { page, errs }
}
const A = await launch(), B = await launch()
const host = await open(A, 'Sanchit')
await host.page.click('.btn.primary.big'); await sleep(5000)
const code = await host.page.$eval('.roomcode', el => el.textContent.trim())
console.log('room', code, 'transport', await host.page.evaluate(() => window.__ggh?.transport))
const guest = await open(B, 'Riya')
await guest.page.type('input[placeholder="ABC123"]', code)
await guest.page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => /^join/i.test(x.textContent.trim()))?.click())
await sleep(6000)
for (const p of [host.page, guest.page]) await p.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))?.click())
await sleep(1200)
await host.page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(6000)
const seen = () => host.page.evaluate(() => {
  const g = window.__ggh?.snap?.players.find(p => p.name === 'Riya')
  return g ? { posture: g.posture, jump: g.jump, stroll: g.tell?.strolling, at: [Math.round(g.x), Math.round(g.z)] } : null
})
console.log('before anything:', JSON.stringify(await seen()))
// stare: hold Q for 1.6s, sample the authority's view
await guest.page.keyboard.down('q')
const stareTrace = []
for (let i = 0; i < 8; i++) { await sleep(200); stareTrace.push((await seen())?.posture) }
await guest.page.keyboard.up('q')
console.log('posture while Q held:', JSON.stringify(stareTrace))
await sleep(500)
// stroll: C is a toggle
await guest.page.keyboard.press('c'); await sleep(500)
const strollOn = await seen()
await guest.page.keyboard.press('c'); await sleep(400)
const strollOff = await seen()
console.log('after C:', JSON.stringify(strollOn), ' then C again:', JSON.stringify(strollOff))
// jump: sample fast, the hop lasts 0.55s
await guest.page.keyboard.press(' ')
let peak = 0
for (let i = 0; i < 8; i++) { await sleep(90); const j = (await seen())?.jump || 0; if (j > peak) peak = j }
console.log('peak jump seen by the authority:', peak)
const stareOk = stareTrace.includes('stare')
const strollOk = strollOn?.stroll === true && strollOff?.stroll === false
const jumpOk = peak > 0
console.log(`stare ${stareOk ? 'PASS' : 'FAIL'}  stroll ${strollOk ? 'PASS' : 'FAIL'}  jump ${jumpOk ? 'PASS' : 'FAIL'}`)
console.log(stareOk || strollOk || jumpOk ? 'RESULT  the authority receives at least one blend verb through the peer transport' : 'RESULT  the extras are still dropped')
console.log('errors:', JSON.stringify([...host.errs, ...guest.errs].slice(0, 3)))
await A.close(); await B.close(); if (vite) vite.kill(); process.exit(0)
