import puppeteer from 'puppeteer-core'
const sleep = ms => new Promise(r => setTimeout(r, ms))
for (const extra of [[], ['--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding']]) {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader', ...extra] })
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' })
  await sleep(800)
  const vis = await page.evaluate(() => document.visibilityState + '|hidden=' + document.hidden)
  const count = () => page.evaluate(() => new Promise(res => {
    let n = 0
    const t0 = performance.now()
    const tick = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else res(n) }
    requestAnimationFrame(tick)
    setTimeout(() => res(n), 1400)
  }))
  const before = await count()
  await page.bringToFront()
  const after = await count()
  const timers = await page.evaluate(() => new Promise(res => { let n = 0; const i = setInterval(() => n++, 50); setTimeout(() => { clearInterval(i); res(n) }, 1000) }))
  console.log(JSON.stringify({ extra: extra.length ? 'throttle-flags' : 'default', vis, rafBefore: before, rafAfter: after, timersPerSec: timers }))
  await browser.close()
}
process.exit(0)
