// Drives the real UI in headless Chrome. Proves the browser path, not just the socket.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const args = process.argv.slice(2)
const arg = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d }
const URL = arg('url', 'http://localhost:5173')
const OUT = arg('out', '/downloads/shots')
const MODE = arg('mode', 'menu')

fs.mkdirSync(OUT, { recursive: true })

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: [
    '--no-sandbox', '--disable-dev-shm-usage',
    '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
    '--window-size=1440,900', '--hide-scrollbars', '--mute-audio'
  ]
})

const logs = []
async function makePage(label) {
  const page = await browser.newPage()
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
  page.on('console', m => {
    const t = m.type()
    if (t === 'error' || t === 'warning') logs.push(`[${label}][${t}] ${m.text()}`)
  })
  page.on('pageerror', e => logs.push(`[${label}][pageerror] ${e.message}`))
  return page
}

async function shot(page, name) {
  const p = `${OUT}/${name}.png`
  await page.screenshot({ path: p })
  console.log('shot', p)
  return p
}

const page = await makePage('A')
await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 })
await new Promise(r => setTimeout(r, 1200))
await shot(page, MODE === 'menu' ? '01-menu' : 'stage')

if (MODE === 'solo') {
  await page.type('input[placeholder="e.g. Sanchit"]', 'Tester')
  await page.click('.btn.primary.big')
  await new Promise(r => setTimeout(r, 1500))
  await shot(page, '02-lobby')
}

console.log('--- console ---')
console.log(logs.length ? logs.slice(0, 40).join('\n') : 'no console errors')
await browser.close()
