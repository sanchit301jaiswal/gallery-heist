import puppeteer from 'puppeteer-core'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const URL = 'https://sanchit301jaiswal.github.io/gallery-heist/'
const launch = () => puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1100,700','--mute-audio'] })
const open = async (b, name) => {
  const page = await b.newPage(); page.setDefaultTimeout(20000)
  await page.setViewport({ width: 1100, height: 700 })
  const errs = []
  page.on('pageerror', e => errs.push('pageerror: ' + e.message.slice(0, 140)))
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 140)) })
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
await sleep(1500)
await host.page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(7000)
const pg = guest.page
const pos = () => pg.evaluate(() => ({ p: window.__dbg?.pos, dx: window.__dbg?.lastDx, dz: window.__dbg?.lastDz, yaw: window.__ggh?.snap?.players?.find(x => x.id === window.__ggh.myId)?.yaw }))
const press = async (k, ms = 700) => { await pg.keyboard.down(k); await sleep(ms); await pg.keyboard.up(k); await sleep(250) }
const run = async (label, k) => {
  const a = await pos()
  await pg.keyboard.down(k)
  const trace = []
  for (let i = 0; i < 5; i++) { await sleep(300); const p = await pos(); trace.push([p.p?.x, p.p?.z]) }
  await pg.keyboard.up(k); await sleep(300)
  const b = await pos()
  console.log(label + ' trace', JSON.stringify(trace))
  const mx = (b.p?.x ?? 0) - (a.p?.x ?? 0), mz = (b.p?.z ?? 0) - (a.p?.z ?? 0)
  console.log(label, JSON.stringify({ moved: [Math.round(mx * 100) / 100, Math.round(mz * 100) / 100], dist: Math.round(Math.hypot(mx, mz) * 100) / 100, inputDir: [a.dx, a.dz], bodyYawBefore: a.yaw, bodyYawAfter: b.yaw }))
}
console.log('start pos', JSON.stringify(await pos()))
await run('W', 'w'); await run('S', 's'); await run('A', 'a'); await run('D', 'd')
console.log('pointerLock:', await pg.evaluate(() => !!document.pointerLockElement))
await pg.mouse.click(550, 350); await sleep(600)
console.log('pointerLock after a canvas click:', await pg.evaluate(() => !!document.pointerLockElement))
const before = await pg.evaluate(() => window.__dbg?.yaw ?? null)
await pg.mouse.move(550, 350); await pg.mouse.down(); await pg.mouse.move(850, 350, { steps: 8 }); await pg.mouse.up()
await sleep(400)
const after = await pg.evaluate(() => window.__dbg?.yaw ?? null)
console.log('camera yaw before/after a drag:', before, after)
console.log('errors:', JSON.stringify([...host.errs, ...guest.errs].slice(0, 3)))
await A.close(); await B.close(); process.exit(0)
