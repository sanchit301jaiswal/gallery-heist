import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
await up('http://127.0.0.1:5173'); await sleep(400)
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1100,700','--mute-audio'] })
const p = await b.newPage(); await p.setViewport({ width: 1100, height: 700 })
await p.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality','low') })
await p.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' }); await sleep(2200)
await p.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await p.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await p.click('.btn.primary.big'); await sleep(3500)
const code = await p.$eval('.roomcode', el => el.textContent.trim())
const bot = spawn('node', ['scripts/bot.mjs','--room',code,'--name','Riya','--team','security','--life','90000'], { stdio: 'ignore' })
await sleep(2500)
await p.evaluate(() => { const x=[...document.querySelectorAll('.btn')].find(y=>y.textContent.includes('I am ready')); x&&x.click() })
await sleep(400)
await p.evaluate(() => { const x=[...document.querySelectorAll('.btn')].find(y=>y.textContent.includes('Start the heist')); x&&x.click() })
await sleep(5000)
const info = await p.evaluate(() => {
  const s = window.__ggh?.snap
  return { crowd: s?.crowd ? { count: s.crowd.count, seed: s.crowd.seed } : null, npcs: (s?.npcs||[]).length, players: s?.players?.length }
})
console.log('crowd in snapshot:', JSON.stringify(info))
await b.close(); bot.kill(); srv.kill(); vite.kill(); process.exit(0)
