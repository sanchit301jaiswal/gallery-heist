// Security loop through the real UI: inspect a work, and the arrest path.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const URL = process.argv[2] || 'http://127.0.0.1:3001'
const results = []
const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`) }
const watchdog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2) }, 105000)
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1024,640','--mute-audio'] })
const page = await browser.newPage()
await page.setViewport({ width: 1024, height: 640 })
await page.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality','low'); localStorage.removeItem('ggh_name') })
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0,300)))
const pos = () => page.evaluate(() => window.__dbg?.pos)
const prompt = () => page.evaluate(() => document.querySelector('.prompt-label')?.textContent || '')
const me = () => page.evaluate(() => { const s = window.__ggh.snap; const m = s.players.find(p => p.id === window.__ggh.myId); return { team: m.team, found: m.stats.found, arrests: m.stats.arrests, x: m.x, z: m.z } })

async function walkTo(tx, tz, budget = 24000) {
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
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3, timeout: 60000 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Officer')
await page.click('.btn.primary.big', { timeout: 60000 }); await sleep(1500)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
const bot = spawn('node', ['scripts/bot.mjs','--room',code,'--name','Tia','--team','thief','--life','110000'], { stdio: 'ignore' })
await sleep(2200)
// switch to security
await page.evaluate(() => { const b = [...document.querySelectorAll('.self-row .seg-btn')].find(x => x.textContent.trim() === 'Security'); b && b.click() })
await sleep(700)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready')); b && b.click() })
await sleep(300)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist')); b && b.click() })
await sleep(4500)
const m0 = await me()
check('joined the match as security', m0.team === 'security', JSON.stringify(m0))

// north gallery paintings sit at z = -26.6; stand in front of one
await walkTo(0.9, -24.6)
await sleep(500)
const pr = await prompt()
console.log('at painting', JSON.stringify(await pos()), 'prompt:', pr)
check('inspect prompt at a painting', /inspect/i.test(pr), pr)
await page.screenshot({ path: '/downloads/shots/ui-security-inspect.png' })
await page.keyboard.down('e')
for (let i = 0; i < 8; i++) {
  await sleep(400)
  const dbg = await page.evaluate(() => ({
    keys: [...(window.__input?.keys || [])],
    eHeld: window.__input?.eHeld,
    prompt: document.querySelector('.prompt-label')?.textContent || '',
    bar: document.querySelector('.pbar > div')?.style?.width || '',
    toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent)
  }))
  console.log('  hold', i, JSON.stringify(dbg))
}
await page.keyboard.up('e'); await sleep(900)
const m1 = await me()
const toast = await page.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '))
check('inspection completes and reports the work', /authentic|forgery/i.test(toast), toast)

// arrest prompt: stand next to the thief bot, which is moving and has no evidence yet
const near = await page.evaluate(() => {
  const s = window.__ggh.snap
  const me = s.players.find(p => p.id === window.__ggh.myId)
  const t = s.players.find(p => p.team === 'thief' && p.id !== me.id)
  return t ? { x: t.x, z: t.z, susp: t.suspicion } : null
})
console.log('thief at', JSON.stringify(near))
if (near) {
  await walkTo(near.x, near.z, 14000)
  await sleep(600)
  const pr2 = await prompt()
  console.log('next to the thief, prompt:', pr2)
  check('no arrest prompt without evidence', !/arrest/i.test(pr2), pr2)
}
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} checks passed`)
clearTimeout(watchdog)
await browser.close(); bot.kill()
process.exit(passed === results.length ? 0 : 1)
