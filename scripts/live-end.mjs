// The end screen, on the DEPLOYED bundle, in a real browser.
import puppeteer from 'puppeteer-core'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const URL = 'https://sanchit301jaiswal.github.io/gallery-heist/'
const launch = () => puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1200,760','--mute-audio'] })
const open = async (b, name) => {
  const page = await b.newPage(); page.setDefaultTimeout(25000)
  await page.setViewport({ width: 1200, height: 760 })
  const errs = []
  page.on('pageerror', e => errs.push('pageerror: ' + e.message.slice(0, 140)))
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 140)) })
  await page.evaluateOnNewDocument(() => localStorage.setItem('ggh_quality', 'low'))
  await page.goto(URL, { waitUntil: 'domcontentloaded' }); await sleep(4500)
  await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
  await page.type('input[placeholder="e.g. Sanchit"]', name, { delay: 20 })
  return { page, errs }
}
const A = await launch(), B = await launch()
const host = await open(A, 'Sanchit')
await host.page.click('.btn.primary.big'); await sleep(5000)
const code = await host.page.$eval('.roomcode', el => el.textContent.trim()).catch(() => null)
const guest = await open(B, 'Riya')
await guest.page.type('input[placeholder="ABC123"]', code)
await guest.page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => /^join/i.test(x.textContent.trim()))?.click())
await sleep(12000)
for (const p of [host.page, guest.page]) await p.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))?.click())
await sleep(1000)
await host.page.evaluate(() => [...document.querySelectorAll('.seg-btn')].find(b => b.textContent.trim() === '3m')?.click())
await sleep(1000)
await host.page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(4000)
console.log('bundle', JSON.stringify(await host.page.evaluate(() => [...document.querySelectorAll('script')].map(s => (s.src || '').split('/').pop()).filter(Boolean))))
console.log('running', await host.page.evaluate(() => window.__ggh?.snap?.state), 'duration', await host.page.evaluate(() => window.__ggh?.snap?.duration))
const errLog = []
for (let i = 0; i < 130; i++) {
  const st = await host.page.evaluate(() => window.__ggh?.snap?.state)
  const e = await host.page.evaluate(() => window.__ggh?.error || '')
  const ge = await guest.page.evaluate(() => window.__ggh?.error || '').catch(() => 'guest-gone')
  if (e || ge) errLog.push({ t: i * 2, host: e, guest: ge })
  if (st === 'ended') break
  await sleep(2000)
}
console.log('error banner seen during the round:', JSON.stringify(errLog.slice(0, 6)))
const res = await host.page.evaluate(() => ({
  state: window.__ggh?.snap?.state, winner: window.__ggh?.snap?.winner, reason: window.__ggh?.snap?.endReason,
  text: document.querySelector('.results')?.innerText.replace(/\s+/g, ' ').slice(0, 260) || 'NO RESULTS',
  rematch: !!document.querySelector('.results .btn')
}))
console.log(JSON.stringify(res))
await host.page.screenshot({ path: '/downloads/shots/live-end-screen.png' })
console.log('errors', JSON.stringify([...host.errs, ...guest.errs].slice(0, 3)))
const ok = res.state === 'ended' && !!res.winner && !!res.reason && res.text !== 'NO RESULTS' && res.rematch
console.log(ok ? 'PASS  the end screen works on the LIVE bundle' : 'FAIL')
await A.close(); await B.close(); process.exit(ok ? 0 : 1)
