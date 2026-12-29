# Forgery painting screen: integration note

Drop-in replacement for the three-pass needle-timing forge in `src/ui/Forge.tsx`.
Everything lives in `src/ui/forge/`. No new dependencies: React 18, one 2D
canvas, one CSS file.

## Files

| File | What it is |
| --- | --- |
| `ForgePainting.tsx` | The full-screen painting screen. The component to mount. |
| `likeness.ts` | The scoring engine. Pure functions, no React. |
| `paint.ts` | Brush stamping, stroke replay, the live stroke painter. |
| `palette.ts` | 16 paint colours and the three brush widths plus the eraser. |
| `forge.css` | All styling, scoped under `.forge-root`. |
| `standalone.tsx` | Route + mount for driving the screen on its own. |
| `demoRefs.ts` | Three generated reference paintings, used by the standalone mount. |
| `index.ts` | Barrel export. |

## Mount it

```tsx
import { ForgePainting, type ForgeResult } from './ui/forge'

<ForgePainting
  targets={[{ id: paintingId, title: painting.title, image: photoDataUrl }]}
  threshold={snap.settings.forgeryThreshold}   // host-set pass line, 0-100
  initialTargetId={lastPhotographedId}
  onCancel={() => setForgeOpen(false)}
  onFinish={(r: ForgeResult) => {
    // r = { targetId, likeness, threshold, passed, image (PNG data URL), strokes }
    net.sendAction('forge', { painting: r.targetId, quality: Math.round(r.likeness) })
    setForgeOpen(false)
  }}
/>
```

`targets` is the list of works the thief photographed. CHANGE cycles through it.
The screen renders `position: fixed` over everything, so it does not need a
portal or a layout slot.

### Wiring it into the current build

1. In `src/App.tsx`, replace the `{ui.forgeOpen && <ForgeModal />}` line with the
   block above. `src/ui/Forge.tsx` (the timing game) can be deleted.
2. `targets` maps `priv.photos` to the painting images the game already has.
   `shared/world.js` `PAINTINGS` entries need an image URL or a colour field; the
   screen only needs something it can draw into an `<img>`.
3. Add the threshold to the room settings: a `forgeryThreshold` number, default
   60, surfaced in the lobby and sent in the snapshot. Server and `shared/` have
   no notion of it today.

### Known, accepted for tonight

The likeness number is computed on the client and sent in the existing `forge`
action, which the server stores unvalidated. A player could send `quality: 100`
without painting. Fine for a party game; it would need a server-side replay of
the stroke list (or a signed score) to be honest in a ranked mode.

## Controls

- Pointer paints on the canvas. No pressure, no tilt; strokes are smoothed
  through quadratic midpoints so a fast mouse still draws a curve.
- Palette: 16 blobs, two columns. Click to switch colour. Picking a colour while
  the eraser is active switches back to NORMAL.
- THIN / NORMAL / THICK / ERASER. Radii 5 / 13 / 30 canvas px on a 1000px canvas,
  scaled with the sheet. The eraser has its own fixed width (34).
- Undo / redo buttons, `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`. CLEAR ALL wipes.
  `[` and `]` cycle brushes. `Escape` cancels.
- CANCEL arms on the first click when there is paint on the sheet, so a
  misclick does not throw the forgery away.
- FINISH below the pass line does not close the screen. It shows a plain line:
  "Too rough to pass as the original. You are at 48.6% and the gallery needs 60%."
- CHANGE keeps the paint and re-scores against the new photograph, because
  discarding work on a reference switch would be a worse surprise.

## Standalone route (for the checker)

Any URL carrying `forge` mounts the screen alone: no room, no 3D scene, no
socket. `src/main.tsx` also loads `App` lazily, so the forge route never pulls
three.js.

```
/?forge=1                        pass line 60, three demo references
/?forge=1&threshold=75           pass line 75
/?forge=1&targets=1              only one reference, so CHANGE reports why it cannot cycle
/?forge=1&refs=<url>|<url>       your own reference images (pipe separated)
/?forge=1&target=<index|id>      which reference opens first
#forge?threshold=55              same thing in the hash
```

Readouts on the root element for a headless driver:

| Where | What |
| --- | --- |
| `[data-testid="likeness"]` text | `"75.4%"` |
| `.forge-root` `data-likeness` | `75.4` |
| `.forge-root` `data-coverage` | painted fraction of the weighted grid, 0-1 |
| `.forge-root` `data-strokes` | committed stroke count |
| `.forge-root` `data-threshold` | the pass line in force |
| `[data-testid="forge-notice"]` | the below-threshold message |
| `[data-testid="forge-result"]` | appears only when FINISH is accepted, `data-likeness` on it |
| `window.__forgeResult` | the last accepted `ForgeResult` |

Handy selectors: `[data-brush-id="thin|normal|thick|eraser"]`,
`[data-color="<palette id>"]`, `[data-action="undo|redo|clear|cancel|finish|change"]`,
`[data-testid="forge-canvas"]`.

## How the likeness score works

Two bitmaps, no clock anywhere:

1. Both the reference photo and the paint layer are downsampled onto the same
   grid (`gridFor`, longest side 64 cells) with `drawImage`, so a 4-pixel brush
   stroke is judged at the same scale as a background wash.
2. The reference is clustered into 8 colour regions by k-means (deterministic
   seeding, 6 iterations).
3. **Area weight.** Each cell's weight is the share of the reference its colour
   region covers, floored at 12% for small regions. A cell in a background that
   fills 40% of the painting therefore counts about eight times a cell on an
   eyelash. This is what makes big colour masses move the bar and fine detail
   barely register, which is the rule the real game teaches.
4. **Perceptual match.** Colour difference uses the redmean metric, fed through
   `exp(-(d * 4.2)^2)`: an exact match is 1.0, a hand-mixed near match around
   0.75, a wrong colour near zero.
5. Unpainted cells score 0, so a blank sheet is 0% and leaving canvas bare holds
   the bar down.
6. `score = 100 * Σ(weight * match) / Σ(weight)`, rounded to one decimal.

Nothing in the loop reads elapsed time, stroke count, or pointer speed. The same
paint produces the same number, which is what makes undo/redo and the threshold
prop trustworthy.

Measured on the headless run (`scripts/forge-evidence.mjs`, `/downloads/forge-evidence.json`):

| State | Likeness |
| --- | --- |
| Blank sheet | 0.0% |
| Thick background wash plus blocked-in colour masses | 75.5% |
| Same sheet, then 15 THIN detail strokes (eyes, mouth, hair) | 75.4% |
| Ten thick scribbles in deliberately wrong colours, full coverage | 24.1% |

The wash and the masses are 60-ish strokes and move the bar 75 points; fifteen
fine strokes move it by nothing measurable. That is the intended shape.

## Tuning

`scoreLikeness({ reference, paint, options })` takes `{ gridMax, tolerance, detailFloor }`.
Raise `tolerance` to be more forgiving of colour, raise `detailFloor` to make
small regions count more. Defaults: `64`, `4.2`, `0.12`.

## Evidence

`scripts/forge-evidence.mjs` drives the standalone route with real mouse input
and writes screenshots plus `forge-evidence.json` to `/downloads`. Run it against
a served build:

```
npm run build
npx vite preview --port 5199 &
STAGE=a node scripts/forge-evidence.mjs   # blank, forgery attempt, detail pass, finish
STAGE=b node scripts/forge-evidence.mjs   # wrong copy, brush widths, eraser, undo/redo
STAGE=c node scripts/forge-evidence.mjs   # change target, pass line 90 blocks, pass line 45 passes
```

### The route wiring itself

`src/main.tsx`, in full:

```tsx
import { createRoot } from 'react-dom/client'
import { ForgeStandalone, readForgeRoute } from './ui/forge/standalone'
import './styles.css'

const route = readForgeRoute()
const root = createRoot(document.getElementById('root')!)

if (route.active) {
  root.render(<ForgeStandalone threshold={route.threshold} targets={route.targets} initialTargetId={route.initialTargetId} />)
} else {
  // Loaded on demand so the painting screen never pays for three.js.
  import('./App').then(({ default: App }) => root.render(<App />))
}
```
