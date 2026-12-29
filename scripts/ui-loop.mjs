import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const results = []
const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`) }
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1024,640','--mute-audio'] })
const page = await browser.newPage()
await page.setViewport({ width: 1024, height: 640 })
await page.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality','low'); localStorage.removeItem('ggh_name') })
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0,300)))
await page.goto('http://127.0.0.1:5173', { waitUntil:'domcontentloaded' })
await sleep(1800)
await page.click('input[placeholder="e.g. Sanchit"]', {clickCount:3})
await page.type('input[placeholder="e.g. Sanchit"]','Sanchit')
await page.click('.btn.primary.big'); await sleep(1600)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
const bot = spawn('node', ['scripts/bot.mjs','--room',code,'--name','Riya','--team','security','--life','90000'], {stdio:'ignore'})
await sleep(2200)
await page.evaluate(()=>{const b=[...document.querySelectorAll('.btn')].find(x=>x.textContent.includes('I am ready'));b&&b.click()})
await sleep(300)
await page.evaluate(()=>{const b=[...document.querySelectorAll('.btn')].find(x=>x.textContent.includes('Start the heist'));b&&b.click()})
await sleep(4000)
for (let i = 0; i < 10; i++) {
  await page.keyboard.down('s'); await sleep(2000); await page.keyboard.up('s'); await sleep(300)
  const st = await page.evaluate(() => ({ pos: window.__dbg?.pos, prompt: document.querySelector('.prompt-label')?.textContent || '' }))
  console.log('  step', i, JSON.stringify(st.pos), 'prompt:', st.prompt)
  if (st.prompt && st.prompt.toLowerCase().includes('photograph')) break
}
const prompt = await page.evaluate(() => document.querySelector('.prompt-label')?.textContent || '')
check('walking up to a painting shows the photograph prompt', /photograph/i.test(prompt), prompt)
await page.screenshot({ path: '/downloads/shots/ui-01-prompt.png' })
await page.keyboard.down('e')
await sleep(2600)
await page.keyboard.up('e')
await sleep(1200)
const mine = await page.evaluate(() => {
  const s = window.__ggh.snap
  const me = s.players.find(p => p.id === window.__ggh.myId)
  return { photos: me.photos, susp: me.suspicion, toast: [...document.querySelectorAll('.toast')].map(t => t.textContent) }
})
check('holding E photographs the painting', mine.photos >= 1, JSON.stringify(mine))
check('photograph raised suspicion', mine.susp >= 10, String(mine.susp))
await page.screenshot({ path: '/downloads/shots/ui-02-photographed.png' })
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} checks passed`)
await browser.close(); bot.kill(); process.exit(passed === results.length ? 0 : 1)
