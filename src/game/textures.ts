import * as THREE from 'three'

const cache = new Map<string, THREE.Texture>()

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a += 0x6d2b79f5
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return c
}

function finish(c: HTMLCanvasElement, repeat = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

/* ------------------------------------------------------------------ marble */
export function marbleTexture(tint = '#f0eae0', vein = '#8b8478', seed = 3, size = 512) {
  const key = `marble${tint}${vein}${seed}${size}`
  if (cache.has(key)) return cache.get(key)!
  const c = canvas(size, size)
  const ctx = c.getContext('2d')!
  const r = rng(seed)
  ctx.fillStyle = tint
  ctx.fillRect(0, 0, size, size)

  // soft cloudy patches
  for (let i = 0; i < 60; i++) {
    const x = r() * size, y = r() * size, rad = 40 + r() * 180
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
    const a = 0.02 + r() * 0.05
    g.addColorStop(0, `rgba(255,255,255,${a})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill()
  }

  // veins
  for (let i = 0; i < 26; i++) {
    ctx.beginPath()
    let x = r() * size, y = r() * size
    ctx.moveTo(x, y)
    const segs = 4 + Math.floor(r() * 5)
    for (let s = 0; s < segs; s++) {
      const cx1 = x + (r() - 0.5) * 220, cy1 = y + (r() - 0.5) * 220
      const cx2 = x + (r() - 0.5) * 260, cy2 = y + (r() - 0.5) * 260
      x += (r() - 0.5) * 260; y += (r() - 0.5) * 260
      ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x, y)
    }
    const strong = r() > 0.55
    ctx.strokeStyle = strong ? vein : 'rgba(150,145,135,0.35)'
    ctx.globalAlpha = strong ? 0.22 + r() * 0.25 : 0.12 + r() * 0.12
    ctx.lineWidth = strong ? 1.2 + r() * 2.4 : 0.6 + r() * 1.2
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  // fine grain
  const img = ctx.getImageData(0, 0, size, size)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 14
    d[i] += n; d[i + 1] += n; d[i + 2] += n
  }
  ctx.putImageData(img, 0, 0)

  const t = finish(c, 1)
  cache.set(key, t)
  return t
}

/* -------------------------------------------------------------------- wood */
export function woodTexture(base = '#5b3a22', dark = '#33200f', seed = 7) {
  const key = `wood${base}${seed}`
  if (cache.has(key)) return cache.get(key)!
  const w = 512, h = 512
  const c = canvas(w, h)
  const ctx = c.getContext('2d')!
  const r = rng(seed)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 220; i++) {
    const y = r() * h
    ctx.beginPath()
    ctx.moveTo(0, y)
    let cy = y
    for (let x = 0; x <= w; x += 32) {
      cy += (r() - 0.5) * 5
      ctx.lineTo(x, cy)
    }
    ctx.strokeStyle = r() > 0.5 ? dark : 'rgba(255,220,180,0.05)'
    ctx.globalAlpha = 0.08 + r() * 0.22
    ctx.lineWidth = 0.6 + r() * 2.6
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  // plank seams
  for (let i = 1; i < 4; i++) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    ctx.fillRect(0, (h / 4) * i, w, 2)
  }
  const t = finish(c, 1)
  cache.set(key, t)
  return t
}

/* ----------------------------------------------------------------- plaster */
export function plasterTexture(base = '#d9cbb4', seed = 5) {
  const key = `plaster${base}${seed}`
  if (cache.has(key)) return cache.get(key)!
  const s = 256
  const c = canvas(s, s)
  const ctx = c.getContext('2d')!
  const r = rng(seed)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, s, s)
  for (let i = 0; i < 2600; i++) {
    const a = 0.02 + r() * 0.06
    ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(60,50,40,${a})`
    ctx.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2)
  }
  // shallow panel joints: they catch the light and stop the wall reading as paper
  for (let i = 0; i < 2; i++) {
    const x = (s / 2) * i
    ctx.fillStyle = 'rgba(70,58,44,0.22)'
    ctx.fillRect(x, 0, 2, s)
    ctx.fillStyle = 'rgba(255,250,238,0.20)'
    ctx.fillRect(x + 2, 0, 1, s)
  }
  // a soft vertical wash so the tile is not perfectly even
  const wg = ctx.createLinearGradient(0, 0, 0, s)
  wg.addColorStop(0, 'rgba(255,246,228,0.10)')
  wg.addColorStop(0.55, 'rgba(0,0,0,0)')
  wg.addColorStop(1, 'rgba(40,30,20,0.10)')
  ctx.fillStyle = wg
  ctx.fillRect(0, 0, s, s)
  const t = finish(c, 1)
  cache.set(key, t)
  return t
}

/* ------------------------------------------------------------------- brick */
export function brickTexture(base = '#b98b5e', seed = 7, size = 512) {
  const key = `brick${base}${seed}`
  if (cache.has(key)) return cache.get(key)!
  const c = canvas(size, size)
  const ctx = c.getContext('2d')!
  const r = rng(seed)
  ctx.fillStyle = '#8a6b4a'
  ctx.fillRect(0, 0, size, size)
  const rows = 10
  const cols = 6
  const bh = size / rows
  const bw = size / cols
  for (let row = 0; row < rows; row++) {
    const off = (row % 2) * bw * 0.5
    for (let col = -1; col <= cols; col++) {
      const x = col * bw + off + 2
      const y = row * bh + 2
      const shade = 0.82 + r() * 0.34
      const col2 = new THREE.Color(base).multiplyScalar(shade)
      ctx.fillStyle = `#${col2.getHexString()}`
      ctx.fillRect(x, y, bw - 4, bh - 4)
      ctx.fillStyle = 'rgba(255,236,205,0.10)'
      ctx.fillRect(x, y, bw - 4, 2)
      ctx.fillStyle = 'rgba(60,38,22,0.16)'
      ctx.fillRect(x, y + bh - 6, bw - 4, 2)
    }
  }
  for (let i = 0; i < 3000; i++) {
    ctx.fillStyle = r() > 0.5 ? 'rgba(255,240,215,0.05)' : 'rgba(70,45,25,0.06)'
    ctx.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 2)
  }
  const t = finish(c, 1)
  cache.set(key, t)
  return t
}

/* ------------------------------------------------------- patterned terrazzo */
export function terrazzoTexture(seed = 11, size = 512) {
  const key = `terrazzo${seed}`
  if (cache.has(key)) return cache.get(key)!
  const c = canvas(size, size)
  const ctx = c.getContext('2d')!
  const r = rng(seed)
  ctx.fillStyle = '#d8cbb2'
  ctx.fillRect(0, 0, size, size)
  const cells = 8
  const cs = size / cells
  const tones = ['#d9ccb3', '#cbb99c', '#c2ac8c', '#e0d4bd', '#b9a488', '#cfc0a4']
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      ctx.fillStyle = tones[Math.floor(r() * tones.length)]
      ctx.fillRect(x * cs + 1, y * cs + 1, cs - 2, cs - 2)
      if (r() > 0.55) {
        ctx.fillStyle = 'rgba(140,100,70,0.18)'
        ctx.beginPath()
        ctx.arc(x * cs + cs / 2, y * cs + cs / 2, cs * 0.22, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  ctx.strokeStyle = 'rgba(90,70,50,0.35)'
  ctx.lineWidth = 1.5
  for (let i = 0; i <= cells; i++) {
    ctx.beginPath(); ctx.moveTo(i * cs, 0); ctx.lineTo(i * cs, size); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, i * cs); ctx.lineTo(size, i * cs); ctx.stroke()
  }
  ctx.strokeStyle = '#a8834f'
  ctx.lineWidth = 10
  ctx.strokeRect(5, 5, size - 10, size - 10)
  ctx.strokeStyle = '#8d6a3f'
  ctx.lineWidth = 3
  ctx.strokeRect(22, 22, size - 44, size - 44)
  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle = r() > 0.5 ? 'rgba(255,250,235,0.06)' : 'rgba(80,60,40,0.05)'
    ctx.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 2)
  }
  const t = finish(c, 1)
  cache.set(key, t)
  return t
}

/* ------------------------------------------------------------------ carpet */
export function carpetTexture(base = '#5c1f24', seed = 9) {
  const key = `carpet${base}${seed}`
  if (cache.has(key)) return cache.get(key)!
  const s = 256
  const c = canvas(s, s)
  const ctx = c.getContext('2d')!
  const r = rng(seed)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, s, s)
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = `rgba(${r() > 0.5 ? '255,220,180' : '20,10,10'},${0.02 + r() * 0.06})`
    ctx.fillRect(r() * s, r() * s, 1, 1 + r() * 2)
  }
  // border motif
  ctx.strokeStyle = 'rgba(200,170,110,0.55)'
  ctx.lineWidth = 3
  ctx.strokeRect(12, 12, s - 24, s - 24)
  ctx.strokeStyle = 'rgba(200,170,110,0.3)'
  ctx.lineWidth = 1
  ctx.strokeRect(22, 22, s - 44, s - 44)
  const t = finish(c, 1)
  cache.set(key, t)
  return t
}

/* --------------------------------------------------------------- ceilings */
export function ceilingTexture(seed = 4) {
  const key = `ceil${seed}`
  if (cache.has(key)) return cache.get(key)!
  const s = 256
  const c = canvas(s, s)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#e8e0d2'
  ctx.fillRect(0, 0, s, s)
  ctx.strokeStyle = 'rgba(150,138,120,0.55)'
  ctx.lineWidth = 6
  ctx.strokeRect(0, 0, s, s)
  ctx.strokeStyle = 'rgba(160,148,128,0.35)'
  ctx.lineWidth = 2
  ctx.strokeRect(18, 18, s - 36, s - 36)
  const g = ctx.createRadialGradient(s / 2, s / 2, 10, s / 2, s / 2, s * 0.7)
  g.addColorStop(0, 'rgba(255,250,240,0.35)')
  g.addColorStop(1, 'rgba(120,110,95,0.25)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, s, s)
  const t = finish(c, 1)
  cache.set(key, t)
  return t
}

/* --------------------------------------------------------------- artworks */
const PALETTES = [
  ['#1b2b3a', '#d9a441', '#c8553d', '#f0e3cd', '#3f6d7a'],
  ['#2a1f2d', '#e0b0a0', '#8e6bbf', '#f4e7d0', '#5a3b52'],
  ['#12211c', '#7fa88a', '#d9c8a0', '#c8553d', '#2f4a3f'],
  ['#2b1a12', '#c47b3a', '#e8d5b0', '#6b3f2a', '#a8442a'],
  ['#101827', '#4a6fa5', '#c9d6e8', '#d9a441', '#243b5c'],
  ['#221a10', '#b9a06a', '#efe2c6', '#7a5a35', '#4a3a22']
]

export function artTexture(seed: number, w = 512, h = 384) {
  const key = `art${seed}${w}${h}`
  if (cache.has(key)) return cache.get(key)!
  const c = canvas(w, h)
  const ctx = c.getContext('2d')!
  const r = rng(seed * 977 + 13)
  const pal = PALETTES[seed % PALETTES.length]
  const style = seed % 5

  if (style === 0) {
    // colour-field / abstract expressionist
    ctx.fillStyle = pal[0]
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 26; i++) {
      ctx.globalAlpha = 0.25 + r() * 0.6
      ctx.fillStyle = pal[1 + Math.floor(r() * 4)]
      const x = r() * w, y = r() * h
      ctx.beginPath()
      ctx.ellipse(x, y, 20 + r() * 130, 12 + r() * 90, r() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 0.9
    for (let i = 0; i < 40; i++) {
      ctx.strokeStyle = pal[1 + Math.floor(r() * 4)]
      ctx.lineWidth = 1 + r() * 7
      ctx.beginPath()
      const x = r() * w, y = r() * h
      ctx.moveTo(x, y)
      ctx.bezierCurveTo(x + (r() - 0.5) * 200, y + (r() - 0.5) * 200, x + (r() - 0.5) * 260, y + (r() - 0.5) * 200, x + (r() - 0.5) * 300, y + (r() - 0.5) * 220)
      ctx.stroke()
    }
  } else if (style === 1) {
    // landscape with horizon
    const g = ctx.createLinearGradient(0, 0, 0, h * 0.62)
    g.addColorStop(0, pal[1]); g.addColorStop(1, pal[3])
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h * 0.62)
    ctx.fillStyle = pal[0]
    ctx.fillRect(0, h * 0.62, w, h * 0.38)
    const sunX = w * (0.2 + r() * 0.6)
    const sg = ctx.createRadialGradient(sunX, h * 0.45, 2, sunX, h * 0.45, 90)
    sg.addColorStop(0, 'rgba(255,240,200,0.95)')
    sg.addColorStop(1, 'rgba(255,220,160,0)')
    ctx.fillStyle = sg
    ctx.fillRect(0, 0, w, h * 0.7)
    for (let layer = 0; layer < 4; layer++) {
      ctx.fillStyle = [pal[4], pal[2], pal[0], '#0d0d10'][layer]
      ctx.globalAlpha = 0.75
      ctx.beginPath()
      ctx.moveTo(0, h)
      let y = h * (0.6 + layer * 0.06)
      ctx.lineTo(0, y)
      for (let x = 0; x <= w; x += 24) {
        y += (r() - 0.5) * 14
        ctx.lineTo(x, Math.max(h * 0.5, Math.min(h * 0.95, y)))
      }
      ctx.lineTo(w, h)
      ctx.closePath()
      ctx.fill()
    }
    ctx.globalAlpha = 1
    // water reflection strokes
    ctx.globalAlpha = 0.25
    for (let i = 0; i < 30; i++) {
      ctx.strokeStyle = pal[3]
      ctx.lineWidth = 1 + r() * 2
      const y = h * (0.66 + r() * 0.3)
      ctx.beginPath(); ctx.moveTo(r() * w, y); ctx.lineTo(r() * w, y); ctx.stroke()
    }
    ctx.globalAlpha = 1
  } else if (style === 2) {
    // portrait
    ctx.fillStyle = pal[0]
    ctx.fillRect(0, 0, w, h)
    const g = ctx.createRadialGradient(w * 0.5, h * 0.42, 30, w * 0.5, h * 0.42, w * 0.6)
    g.addColorStop(0, 'rgba(255,235,200,0.20)')
    g.addColorStop(1, 'rgba(0,0,0,0.55)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)
    // shoulders
    ctx.fillStyle = pal[4]
    ctx.beginPath()
    ctx.ellipse(w * 0.5, h * 1.05, w * 0.42, h * 0.42, 0, 0, Math.PI * 2)
    ctx.fill()
    // neck + head
    ctx.fillStyle = pal[3]
    ctx.fillRect(w * 0.44, h * 0.5, w * 0.12, h * 0.2)
    ctx.beginPath()
    ctx.ellipse(w * 0.5, h * 0.42, w * 0.135, h * 0.19, 0, 0, Math.PI * 2)
    ctx.fill()
    // hair
    ctx.fillStyle = pal[2]
    ctx.beginPath()
    ctx.ellipse(w * 0.5, h * 0.33, w * 0.15, h * 0.12, 0, Math.PI, Math.PI * 2)
    ctx.fill()
    // features
    ctx.fillStyle = 'rgba(40,25,20,0.75)'
    ctx.beginPath(); ctx.ellipse(w * 0.46, h * 0.4, 4, 2.5, 0, 0, 7); ctx.fill()
    ctx.beginPath(); ctx.ellipse(w * 0.54, h * 0.4, 4, 2.5, 0, 0, 7); ctx.fill()
    ctx.strokeStyle = 'rgba(120,50,45,0.6)'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.48, 9, 0.2, Math.PI - 0.2); ctx.stroke()
  } else if (style === 3) {
    // still life
    ctx.fillStyle = pal[0]; ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = pal[4]
    ctx.fillRect(0, h * 0.68, w, h * 0.32)
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = pal[1 + Math.floor(r() * 4)]
      ctx.beginPath()
      ctx.ellipse(w * (0.18 + i * 0.13), h * (0.6 + r() * 0.08), 26 + r() * 34, 24 + r() * 30, r(), 0, Math.PI * 2)
      ctx.fill()
    }
    // vase
    ctx.fillStyle = pal[2]
    ctx.beginPath()
    ctx.moveTo(w * 0.5, h * 0.3)
    ctx.bezierCurveTo(w * 0.42, h * 0.45, w * 0.4, h * 0.62, w * 0.5, h * 0.68)
    ctx.bezierCurveTo(w * 0.6, h * 0.62, w * 0.58, h * 0.45, w * 0.5, h * 0.3)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 4
    ctx.beginPath(); ctx.moveTo(w * 0.47, h * 0.34); ctx.lineTo(w * 0.46, h * 0.62); ctx.stroke()
  } else {
    // geometric / bauhaus
    ctx.fillStyle = pal[3]; ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = pal[1 + Math.floor(r() * 4)]
      ctx.globalAlpha = 0.55 + r() * 0.45
      if (r() > 0.5) {
        ctx.beginPath()
        ctx.arc(r() * w, r() * h, 30 + r() * 110, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.save()
        ctx.translate(r() * w, r() * h)
        ctx.rotate(r() * Math.PI)
        ctx.fillRect(-40 - r() * 60, -12 - r() * 20, 80 + r() * 120, 24 + r() * 40)
        ctx.restore()
      }
    }
    ctx.globalAlpha = 0.9
    ctx.strokeStyle = pal[0]; ctx.lineWidth = 8
    ctx.strokeRect(0, 0, w, h)
  }

  // canvas weave + varnish vignette
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 18
    d[i] += n; d[i + 1] += n; d[i + 2] += n
  }
  ctx.putImageData(img, 0, 0)
  const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.72)
  vg.addColorStop(0, 'rgba(0,0,0,0)')
  vg.addColorStop(1, 'rgba(20,12,4,0.5)')
  ctx.fillStyle = vg
  ctx.fillRect(0, 0, w, h)

  const t = finish(c, 1)
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  cache.set(key, t)
  return t
}

/* ------------------------------------------------------------------ plaque */
export function plaqueTexture(title: string, artist: string) {
  const key = `plaque${title}`
  if (cache.has(key)) return cache.get(key)!
  const w = 256, h = 96
  const c = canvas(w, h)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#c9b68b'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#2a2318'
  ctx.font = 'italic 22px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.fillText(title, w / 2, 40)
  ctx.font = '16px Georgia, serif'
  ctx.fillText(artist, w / 2, 68)
  const t = finish(c, 1)
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  cache.set(key, t)
  return t
}

/* --------------------------------------------------------- brushwork tell */
/**
 * What a forgery looks like when you are close enough to read the canvas: a
 * hurried copy of the real thing, flat in patches, with the strokes running the
 * wrong way. Used as a low-opacity overlay on a fake, fading in as a player
 * walks up to the frame.
 */
export function brushworkTexture(seed = 1) {
  const key = `brush${seed}`
  if (cache.has(key)) return cache.get(key)!
  const w = 256, h = 192
  const c = canvas(w, h)
  const ctx = c.getContext('2d')!
  const r = rng(seed * 313 + 7)
  ctx.clearRect(0, 0, w, h)
  // flat, undifferentiated patches where the forger gave up
  for (let i = 0; i < 14; i++) {
    ctx.globalAlpha = 0.10 + r() * 0.16
    ctx.fillStyle = ['#6b6152', '#8d8271', '#4c463c', '#a59a86'][Math.floor(r() * 4)]
    ctx.fillRect(r() * w, r() * h, 30 + r() * 90, 20 + r() * 60)
  }
  // strokes all running one way, the way a hasty copy does
  ctx.globalAlpha = 0.5
  for (let i = 0; i < 90; i++) {
    const x = r() * w, y = r() * h
    const len = 8 + r() * 26
    const a = -0.5 + r() * 0.28
    ctx.strokeStyle = ['#3a352c', '#7d7361', '#241f18'][Math.floor(r() * 3)]
    ctx.lineWidth = 1 + r() * 2.4
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  const t = finish(c, 1)
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  cache.set(key, t)
  return t
}

/* ------------------------------------------------------------- environment */
export function envTexture() {
  const key = 'env'
  if (cache.has(key)) return cache.get(key)!
  const w = 1024, h = 512
  const c = canvas(w, h)
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#f6e6c8')
  g.addColorStop(0.35, '#d9c6a6')
  g.addColorStop(0.55, '#8c7c66')
  g.addColorStop(0.75, '#4a4136')
  g.addColorStop(1, '#241f19')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  // warm window blobs
  const spots = [[180, 140, 130], [520, 110, 100], [820, 150, 120], [340, 90, 70], [700, 80, 90]]
  for (const [x, y, r] of spots) {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r)
    rg.addColorStop(0, 'rgba(255,246,225,1)')
    rg.addColorStop(1, 'rgba(255,240,210,0)')
    ctx.fillStyle = rg
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.mapping = THREE.EquirectangularReflectionMapping
  t.colorSpace = THREE.SRGBColorSpace
  cache.set(key, t)
  return t
}

/** Soft contact shadow used to ground props and people on the floor. */
export function contactShadowTexture() {
  const key = 'contact'
  if (cache.has(key)) return cache.get(key)!
  const s = 128
  const c = canvas(s, s)
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2)
  g.addColorStop(0, 'rgba(0,0,0,0.55)')
  g.addColorStop(0.55, 'rgba(0,0,0,0.24)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, s, s)
  const t = new THREE.CanvasTexture(c)
  cache.set(key, t)
  return t
}

export function clearTextureCache() { cache.clear() }

/** The painting as a data URL, for the forgery screen's pinned reference photo. */
export function artDataUrl(seed: number, w = 512, h = 384) {
  const key = `arturl${seed}${w}${h}`
  const hit = cache.get(key) as any
  if (hit) return hit as unknown as string
  const tex = artTexture(seed, w, h)
  const el = tex.image as HTMLCanvasElement
  const url = el.toDataURL('image/png')
  cache.set(key, url as any)
  return url
}
