/**
 * Three hand-authored reference paintings for the standalone forge mount, so the
 * screen can be driven with no game assets, no 3D scene and no session.
 * They are flat-shape compositions on purpose: a thief's rough block-in copy is
 * exactly what the likeness score is meant to reward.
 */

function svg(w: number, h: number, body: string) {
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(doc)
}

const GIRL = svg(
  640,
  800,
  `
  <rect width="640" height="800" fill="#26343f"/>
  <rect y="620" width="640" height="180" fill="#1b262e"/>
  <ellipse cx="330" cy="340" rx="146" ry="176" fill="#e2b28f"/>
  <path d="M184 330 Q186 128 330 128 Q474 128 476 330 Q470 236 404 214 Q330 190 256 214 Q190 236 184 330Z" fill="#2b1c16"/>
  <path d="M186 320 Q200 210 300 196 Q330 192 360 196 Q460 210 474 320 Q462 236 330 232 Q198 236 186 320Z" fill="#33211a"/>
  <ellipse cx="276" cy="312" rx="21" ry="15" fill="#f7f2e6"/>
  <ellipse cx="384" cy="312" rx="21" ry="15" fill="#f7f2e6"/>
  <circle cx="278" cy="312" r="10" fill="#20130e"/>
  <circle cx="386" cy="312" r="10" fill="#20130e"/>
  <path d="M250 282 Q276 272 302 282" stroke="#4a2f22" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M358 282 Q384 272 410 282" stroke="#4a2f22" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M330 318 Q336 352 326 362" stroke="#c99374" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M302 402 Q330 414 358 402" stroke="#8f3a2e" stroke-width="9" fill="none" stroke-linecap="round"/>
  <path d="M170 470 Q330 566 490 470 L530 800 L130 800Z" fill="#8c2430"/>
  <path d="M330 480 L330 800 L130 800 Z" fill="#6d1a24"/>
  <path d="M286 470 Q330 512 374 470 L392 528 Q330 566 268 528Z" fill="#c99374"/>
  `,
)

const HARBOUR = svg(
  800,
  620,
  `
  <rect width="800" height="620" fill="#e8c9a0"/>
  <rect width="800" height="150" fill="#c9a7b8"/>
  <rect y="150" width="800" height="120" fill="#b98a76"/>
  <circle cx="560" cy="230" r="58" fill="#f2d98a"/>
  <rect y="330" width="800" height="290" fill="#2f4a56"/>
  <rect y="330" width="800" height="40" fill="#456d78"/>
  <path d="M120 470 L330 470 L300 380 L170 380 Z" fill="#1c2a30"/>
  <rect x="220" y="330" width="14" height="60" fill="#1c2a30"/>
  <path d="M470 500 L640 500 L610 430 L500 430 Z" fill="#22323a"/>
  <rect y="560" width="800" height="60" fill="#1b2c34"/>
  `,
)

const COMPOSITION = svg(
  700,
  700,
  `
  <rect width="700" height="700" fill="#f0e9d8"/>
  <rect x="40" y="40" width="300" height="300" fill="#c0392b"/>
  <rect x="40" y="360" width="180" height="300" fill="#2a3f6b"/>
  <rect x="240" y="360" width="420" height="120" fill="#e0b23c"/>
  <rect x="240" y="500" width="420" height="160" fill="#f0e9d8"/>
  <rect x="360" y="40" width="300" height="300" fill="#f0e9d8"/>
  <rect x="360" y="40" width="300" height="120" fill="#2f2f2f"/>
  <rect x="360" y="180" width="120" height="160" fill="#5f7f5a"/>
  <rect x="500" y="180" width="160" height="160" fill="#f0e9d8"/>
  <rect x="620" y="520" width="40" height="140" fill="#2f2f2f"/>
  `,
)

export interface DemoRef {
  id: string
  title: string
  image: string
}

export const DEMO_TARGETS: DemoRef[] = [
  { id: 'demo-girl', title: 'Study of a Girl in a Shawl', image: GIRL },
  { id: 'demo-harbour', title: 'Harbour, Dusk', image: HARBOUR },
  { id: 'demo-composition', title: 'Composition in Red and Blue', image: COMPOSITION },
]
