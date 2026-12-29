import puppeteer from 'puppeteer-core'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const URL = 'https://sanchit301jaiswal.github.io/gallery-heist/'
const launch = () => puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1100,700','--mute-audio'] })
const open = async (b, name) => {
  const page = await b.newPage(); page.setDefaultTimeout(20000)
  await page.setViewport({ width: 1100, height: 700 })
  const errs = []
  page.on('pageerror', e => errs.push('pageerror: ' + e.message.slice(0, 160)))
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)) })
  page.on('requestfailed', r => errs.push('reqfail: ' + r.url().slice(0, 90) + ' ' + (r.failure()?.errorText || '')))
  await page.goto(URL, { waitUntil: 'domcontentloaded' })
  await sleep(5000)
  const ui = await page.evaluate(() => ({
    body: document.body.innerText.replace(/\s+/g, ' ').slice(0, 120),
    hasName: !!document.querySelector('input[placeholder="e.g. Sanchit"]'),
    canvases: [...document.querySelectorAll('canvas')].map(c => `${c.width}x${c.height}`),
    bundle: [...document.querySelectorAll('script')].map(s => (s.src || '').split('/').pop()).filter(Boolean)
  }))
  return { page, errs, ui }
}
const A = await launch()
const host = await open(A, 'Sanchit')
console.log('LOAD', JSON.stringify(host.ui))
console.log('LOAD ERRORS', JSON.stringify(host.errs.slice(0, 5)))
await host.page.screenshot({ path: '/downloads/shots/live-urgent-menu.png' })
if (!host.ui.hasName) { console.log('NO MENU INPUT - stopping'); await A.close(); process.exit(0) }
await host.page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await host.page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await host.page.click('.btn.primary.big')
await sleep(6000)
const code = await host.page.$eval('.roomcode', el => el.textContent.trim()).catch(() => null)
console.log('ROOM', code, 'errors', JSON.stringify(host.errs.slice(0, 3)))
const B = await launch()
const guest = await open(B, 'Riya')
// the name field must actually hold a name or the button is disabled (which is
// the exact bug the user hit): set it and verify before joining
await guest.page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await guest.page.type('input[placeholder="e.g. Sanchit"]', 'Riya', { delay: 25 })
console.log('guest name field:', JSON.stringify(await guest.page.$eval('input[placeholder="e.g. Sanchit"]', el => el.value)))
await guest.page.type('input[placeholder="ABC123"]', code)
await guest.page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => /^join/i.test(x.textContent.trim()))?.click())
await sleep(45000)
const joined = await guest.page.evaluate(() => ({ names: window.__ggh?.snap?.players?.map(p => p.name) || [], lobby: !!document.querySelector('.roomcode'), code: document.querySelector('.roomcode')?.textContent?.trim() || '', err: window.__ggh?.error || '', status: window.__ggh?.status, transport: window.__ggh?.transport }))
console.log('JOIN', JSON.stringify(joined), 'guest errors', JSON.stringify(guest.errs.slice(0, 3)))
await guest.page.screenshot({ path: '/downloads/shots/live-urgent-guest.png' })
await A.close(); await B.close(); process.exit(0)
