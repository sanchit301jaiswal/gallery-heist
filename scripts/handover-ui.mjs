// The host's process is killed mid-round: do the survivors keep the room?
import puppeteer from 'puppeteer-core'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const URL = process.argv[2] || 'http://127.0.0.1:5173/?static=1'
const launch = () => puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=900,600','--mute-audio'] })
const open = async (b, name) => {
  const page = await b.newPage(); page.setDefaultTimeout(25000)
  await page.setViewport({ width: 900, height: 600 })
  const errs = []
  page.on('pageerror', e => errs.push('pageerror: ' + e.message.slice(0, 140)))
  await page.evaluateOnNewDocument(() => localStorage.setItem('ggh_quality', 'low'))
  await page.goto(URL, { waitUntil: 'domcontentloaded' }); await sleep(4000)
  await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
  await page.type('input[placeholder="e.g. Sanchit"]', name, { delay: 15 })
  return { page, errs, b }
}
const state = (pg) => pg.evaluate(() => {
  const s = window.__ggh?.snap
  const me = s?.players?.find(p => p.id === window.__ggh?.myId)
  return {
    state: s?.state, hostId: s?.hostId, myId: window.__ggh?.myId, players: s?.players?.map(p => p.name),
    timeLeft: s?.timeLeft, scores: s?.scores, seat: me?.name, err: window.__ggh?.error || '',
    transport: window.__ggh?.transport
  }
})

const hostB = await launch()
const host = await open(hostB, 'Host')
await host.page.click('.btn.primary.big'); await sleep(5000)
const code = await host.page.$eval('.roomcode', el => el.textContent.trim()).catch(() => null)
console.log('room', code)
const GUESTS = Number(process.argv[3] || 2)
const guestBrowsers = [], guests = []
for (let i = 1; i <= GUESTS; i++) {
  const b = await launch()
  guestBrowsers.push(b)
  guests.push(await open(b, 'Guest' + i))
}
const g1 = guests[0], g2 = guests[1]
for (const g of guests) {
  await g.page.type('input[placeholder="ABC123"]', code)
  await g.page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => /^join/i.test(x.textContent.trim()))?.click())
  await sleep(6000)
}
for (const g of [host, ...guests]) await g.page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))?.click())
await sleep(1000)
await host.page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(8000)
const before = { g1: await state(g1.page), g2: await state(g2.page) }
console.log('before the kill:', JSON.stringify(before))

// SIGKILL the host's browser: no unload handlers, no goodbye, nothing clean
hostB.process().kill('SIGKILL')
console.log('host killed with SIGKILL at', new Date().toISOString())
for (let i = 0; i < 20; i++) {
  await sleep(2000)
  const a = await state(g1.page).catch(() => null)
  const b = await state(g2.page).catch(() => null)
  const hosted = a?.hostId && (a.hostId === before.g1.myId || a.hostId === before.g2.myId)
  const bothLive = a?.state === 'playing' && b?.state === 'playing'
  if (hosted && bothLive && a.timeLeft < before.g1.timeLeft - 1) {
    console.log('recovered after', (i + 1) * 2, 's:', JSON.stringify({ g1: a, g2: b }))
    break
  }
  if (i === 19) console.log('no recovery in 40s:', JSON.stringify({ g1: a, g2: b }))
}
await sleep(6000)
const afterAll = []
for (const g of guests) afterAll.push(await state(g.page))
const after1 = afterAll[0], after2 = afterAll[1] || afterAll[0]
console.log('after:', JSON.stringify({ g1: after1, g2: after2 }))
await g1.page.screenshot({ path: '/downloads/shots/handover.png' })
const clockMoves = after1.timeLeft < before.g1.timeLeft - 2 && after2.timeLeft < before.g2.timeLeft - 2
const sameHost = after1.hostId === after2.hostId
const ok = after1.state === 'playing' && after2.state === 'playing' &&
  after1.players?.length === 3 && after2.players?.length === 3 &&
  sameHost && after1.seat === 'Guest1' && after2.seat === 'Guest2' && clockMoves && !after1.err && !after2.err
console.log(ok ? 'PASS  the room survived the host being killed, both guests still seated' : 'FAIL  the room did not survive cleanly')
console.log(JSON.stringify({ clockMoves, sameHost, err1: after1.err, err2: after2.err }))
console.log('errors', JSON.stringify([...g1.errs, ...g2.errs].slice(0, 3)))
const everyone = afterAll.every(a => a.state === 'playing' && !a.err && a.seat)
console.log('all survivors:', JSON.stringify(afterAll.map(a => ({ seat: a.seat, state: a.state, t: a.timeLeft, err: a.err }))))
console.log(everyone && ok ? 'PASS  every survivor kept its seat' : 'FAIL  a survivor was lost')
for (const b of guestBrowsers) await b.close()
process.exit(ok && everyone ? 0 : 1)
