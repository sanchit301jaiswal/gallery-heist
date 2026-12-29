import { spawn } from 'node:child_process'
const opts = { stdio: 'inherit', shell: true }
const server = spawn('node', ['server/index.js'], opts)
const vite = spawn('npx', ['vite'], opts)
const stop = () => { server.kill(); vite.kill(); process.exit(0) }
process.on('SIGINT', stop); process.on('SIGTERM', stop)
server.on('exit', (c) => { if (c) { vite.kill(); process.exit(c) } })
