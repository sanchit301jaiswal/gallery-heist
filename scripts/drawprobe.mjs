import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
await sleep(400)
const quality = process.argv[2] || 'medium'
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1000,650','--mute-audio'] })
const page = await browser.newPage(); page.setDefaultTimeout(20000)
await page.setViewport({ width: 1000, height: 650 })
await page.evaluateOnNewDocument(q => { localStorage.setItem('ggh_quality', q) }, quality)
await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' }); await sleep(2200)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big'); await sleep(3200)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Riya', '--team', 'security', '--life', '300000'], { stdio: 'ignore' })
await sleep(2500)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))?.click())
await sleep(400)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(6000)
console.log('game screen:', await page.evaluate(() => !!document.querySelector('.hud')))
const out = await page.evaluate(() => {
  const gl = window.__gl
  const scene = window.__scene || null
  const p = window.__perf || {}
  if (!scene) return { err: 'no scene handle', calls: p.calls, frameMs: p.frameMs }
  const byMat = {}, byGroup = {}
  let meshes = 0, casters = 0, tris = 0
  scene.traverse(o => {
    if (!o.isMesh && !o.isInstancedMesh && !o.isPoints && !o.isSprite && !o.isLine) return
    meshes++
    if (o.castShadow) casters++
    const g = o.geometry
    if (g?.attributes?.position) tris += (g.index ? g.index.count : g.attributes.position.count) / 3
    const m = Array.isArray(o.material) ? 'multi' : (o.material?.name || o.material?.type || 'none')
    byMat[m] = (byMat[m] || 0) + 1
    // walk up to the nearest named ancestor for a grouping
    let n = o.parent, label = 'root'
    while (n) { if (n.name) { label = n.name; break } n = n.parent }
    byGroup[label] = (byGroup[label] || 0) + 1
  })
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 14)
  return { quality: localStorage.getItem('ggh_quality'), calls: p.calls, frameMs: Math.round(p.frameMs * 10) / 10, meshes, casters, tris: Math.round(tris), byMat: top(byMat), byGroup: top(byGroup) }
})
console.log(JSON.stringify(out, null, 1))
await browser.close(); srv.kill(); vite.kill(); process.exit(0)
