import puppeteer from 'puppeteer-core'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1280,800','--mute-audio'] })
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 800 })
const errs = []
p.on('pageerror', e => errs.push(e.message.slice(0, 160)))
p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)) })
await p.goto('http://127.0.0.1:5173/?forge=1', { waitUntil: 'domcontentloaded' })
await sleep(4000)
const info = await p.evaluate(() => {
  const root = document.querySelector('.forge-root')
  const c = document.querySelector('[data-testid="forge-canvas"]')
  const wrap = document.querySelector('.forge-canvas-wrap')
  const r = c?.getBoundingClientRect()
  return {
    root: !!root, rootRect: root ? { w: root.getBoundingClientRect().width, h: root.getBoundingClientRect().height } : null,
    wrap: wrap ? { w: wrap.getBoundingClientRect().width, h: wrap.getBoundingClientRect().height } : null,
    canvas: r ? { w: r.width, h: r.height } : null,
    likeness: root?.getAttribute('data-likeness'),
    bodyText: document.body.innerText.slice(0, 120)
  }
})
console.log(JSON.stringify(info))
await p.screenshot({ path: '/downloads/shots/forge-standalone.png' })
console.log('errors:', errs.length ? JSON.stringify(errs.slice(0, 3)) : 'none')
await b.close(); process.exit(0)
