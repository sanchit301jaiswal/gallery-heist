// The whole thief loop through the real UI: photograph, forge at the table via
// the timing minigame, swap the original, carry it to the EXIT.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const URL = process.argv[2] || 'http://127.0.0.1:5173'
const results = []
const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`) }
const watchdog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2) }, 115000)
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1024,640','--mute-audio'] })
const page = await browser.newPage()
await page.setViewport({ width: 1024, height: 640 })
await page.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality','low'); localStorage.removeItem('ggh_name') })
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0,300)))
const pos = () => page.evaluate(() => window.__dbg?.pos)
const mine = () => page.evaluate(() => { const s = window.__ggh.snap; const m = s.players.find(p => p.id === window.__ggh.myId); return { photos: m.photos, forgeries: m.forgeries, carrying: m.carrying, x: m.x, z: m.z } })
const prompt = () => page.evaluate(() => document.querySelector('.prompt-label')?.textContent || '')

async function walkTo(tx, tz, budget = 22000) {
  const t0 = Date.now()
  while (Date.now() - t0 < budget) {
    const p = await pos()
    if (!p) { await sleep(150); continue }
    if (Math.hypot(tx - p.x, tz - p.z) < 1.1) return p
    const keys = []
    if (Math.abs(tz - p.z) > 0.5) keys.push(tz < p.z ? 'w' : 's')
    if (Math.abs(tx - p.x) > 0.5) keys.push(tx > p.x ? 'd' : 'a')
    await page.keyboard.down('Shift')
    for (const k of keys) await page.keyboard.down(k)
    await sleep(300)
    for (const k of keys) await page.keyboard.up(k)
    await page.keyboard.up('Shift')
    await sleep(90)
  }
  return await pos()
}

await page.goto(URL, { waitUntil: 'domcontentloaded' })
await sleep(1800)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big'); await sleep(1500)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
const bot = spawn('node', ['scripts/bot.mjs','--room',code,'--name','Riya','--team','security','--life','120000'], { stdio: 'ignore' })
await sleep(2200)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready')); b && b.click() })
await sleep(300)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist')); b && b.click() })
await sleep(4000)
console.log('start', JSON.stringify(await pos()))

// 1. photograph a painting on the south wall
await walkTo(1.8, 25.0)
console.log('at painting', JSON.stringify(await pos()), 'prompt:', await prompt())
check('photograph prompt at the painting', /photograph/i.test(await prompt()), await prompt())
await page.keyboard.down('e'); await sleep(2200); await page.keyboard.up('e'); await sleep(700)
let m = await mine()
check('photograph taken', m.photos >= 1, JSON.stringify(m))

// 2. forge at the conservation table
await walkTo(6.6, 14.2)
await sleep(400)
const bp = await prompt()
console.log('at bench', JSON.stringify(await pos()), 'prompt:', bp)
check('forge prompt at the table', /forge/i.test(bp), bp)
await page.keyboard.press('e')
await sleep(900)
const modalOpen = await page.evaluate(() => !!document.querySelector('.modal'))
check('forge minigame opens', modalOpen)
await page.screenshot({ path: '/downloads/shots/ui-forge-modal.png' })
await page.evaluate(() => { const b = [...document.querySelectorAll('.modal .btn')].find(x => x.textContent.includes('Start forging')); b && b.click() })
await sleep(600)
for (let i = 0; i < 3; i++) { await page.keyboard.press('Space'); await sleep(700) }
await sleep(1800)
m = await mine()
check('forgery produced', m.forgeries >= 1, JSON.stringify(m))

// 3. back to the painting and swap
await walkTo(1.8, 25.0)
await sleep(400)
const sp = await prompt()
console.log('back at painting', JSON.stringify(await pos()), 'prompt:', sp)
check('swap prompt once a forgery is ready', /hang|swap|forgery/i.test(sp), sp)
await page.keyboard.down('e'); await sleep(3000); await page.keyboard.up('e'); await sleep(900)
m = await mine()
check('original swapped out and carried', !!m.carrying, JSON.stringify(m))
await page.screenshot({ path: '/downloads/shots/ui-swapped.png' })

// 4. carry it to the EXIT
await walkTo(0, 11.8, 18000)
await sleep(1500)
const score = await page.evaluate(() => window.__ggh.snap.scores.thieves)
check('carrying it into the EXIT banks the value', score > 0, 'thief score ' + score)
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} checks passed`)
clearTimeout(watchdog)
await browser.close(); bot.kill()
process.exit(passed === results.length ? 0 : 1)
