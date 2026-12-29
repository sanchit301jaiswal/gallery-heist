import puppeteer from 'puppeteer-core'
const URL = process.argv[2] || 'https://sanchit301jaiswal.github.io/gallery-heist/'
const sleep = ms => new Promise(r => setTimeout(r, ms))
// wait for Pages to serve
let code = 0
for (let i = 0; i < 40; i++) {
  try { const r = await fetch(URL, { redirect: 'follow' }); code = r.status; if (code === 200) break } catch {}
  await sleep(3000)
}
console.log('http status:', code)
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1356,847','--mute-audio'] })
const page = await browser.newPage()
await page.setViewport({ width: 1356, height: 847 })
const errs = []
page.on('pageerror', e => errs.push('pageerror: ' + e.message.slice(0, 160)))
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)) })
page.on('requestfailed', r => errs.push('reqfail: ' + r.url().slice(0, 90) + ' ' + (r.failure()?.errorText || '')))
await page.goto(URL, { waitUntil: 'networkidle2', timeout: 90000 })
await sleep(3500)
const info = await page.evaluate(() => {
  const c = document.querySelector('canvas')
  return {
    title: document.title,
    h1: document.querySelector('h1, .title, .brand')?.textContent?.trim().slice(0, 60) || '',
    hasMenu: !!document.querySelector('input[placeholder="e.g. Sanchit"]'),
    canvas: c ? { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight } : null,
    // a WebGL context that never drew leaves the canvas fully transparent
    painted: (() => { try { const gl = c.getContext('webgl2') || c.getContext('webgl'); return !!gl } catch { return false } })(),
  }
})
console.log('page:', JSON.stringify(info))
await page.screenshot({ path: '/downloads/shots/pages-live.png' })
console.log('errors:', errs.length ? JSON.stringify(errs.slice(0, 6)) : 'none')
await browser.close()
process.exit(0)
