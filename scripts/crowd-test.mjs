import { Room } from '../server/game.js'
const room = new Room('TEST', { roles: 'fixed' })
const a = room.addPlayer('p1', 'Thief').player
const b = room.addPlayer('p2', 'Guard').player
room.setTeam('p1', 'thief'); room.setTeam('p2', 'security')
console.log('start', JSON.stringify(room.start('p1')))
const snap0 = room.snapshot()
console.log('crowd', JSON.stringify(snap0.crowd), 'npcs', snap0.npcs.length, 'players', snap0.players.length)
console.log('tell', JSON.stringify(snap0.players[0].tell))
for (let i = 0; i < 120; i++) room.tick(0.05)
console.log('crowd t after 6s', room.crowd.t.toFixed(2), 'visitors', room.npcs.length)
const p = room.players.get('p1')
p.x = 0; p.z = 0
for (let i = 0; i < 4; i++) room.tick(0.05)
const s1 = room.snapshot().players.find(x => x.id === 'p1')
console.log('atrium cover', s1.cover, 'tell', JSON.stringify(s1.tell))
for (let i = 0; i < 10; i++) { room.input('p1', { x: 0, z: -1, yaw: Math.PI, run: true }); room.tick(0.05) }
const s2 = room.snapshot().players.find(x => x.id === 'p1')
console.log('running tell', JSON.stringify(s2.tell), 'posture', s2.posture)
room.input('p1', { x: 0, z: 0, yaw: 0, jump: true })
room.tick(0.05)
const s3 = room.snapshot().players.find(x => x.id === 'p1')
console.log('after jump: jump', s3.jump, 'tell.jumping', s3.tell.jumping)
for (let i = 0; i < 15; i++) room.tick(0.05)
console.log('landed: jump', room.snapshot().players.find(x => x.id === 'p1').jump)
p.x = 0; p.z = 0
room.input('p1', { x: 0, z: 0, yaw: 0, posture: 'sit' })
room.tick(0.05)
console.log('sit far from bench ->', room.snapshot().players.find(x => x.id === 'p1').posture)
p.x = 0; p.z = 8.4
room.input('p1', { x: 0, z: 0, yaw: 0, posture: 'sit' })
room.tick(0.05)
const s4 = room.snapshot().players.find(x => x.id === 'p1')
console.log('sit at bench ->', s4.posture, 'pos', s4.x, s4.z, 'tell.seated', s4.tell.seated)
room.input('p1', { x: 0, z: -1, yaw: 0 })
room.tick(0.05)
console.log('after move input ->', room.snapshot().players.find(x => x.id === 'p1').posture)
p.x = 0; p.z = 0
room.input('p1', { x: 0, z: 0, yaw: 0, posture: 'stare' })
room.tick(0.05)
console.log('stare in the middle ->', room.snapshot().players.find(x => x.id === 'p1').posture)
p.x = -6.2; p.z = -24.6
room.input('p1', { x: 0, z: 0, yaw: 0, posture: 'stare' })
room.tick(0.05)
const s5 = room.snapshot().players.find(x => x.id === 'p1')
console.log('stare at painting ->', s5.posture, 'tell.staring', s5.tell.staring)
console.log('snapshot bytes', JSON.stringify(room.snapshot()).length)
