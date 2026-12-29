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
| `palette.ts` | 24 paint colours and the three brush widths plus the eraser. |
| `forge.css` | All styling, scoped under `.forge-root`. |
| `standalone.tsx` | Route + mount for driving the screen on its own. |
| `demoRefs.ts` | Three generated reference paintings, used by the standalone mount. |
| `scoreHarness.tsx` | Audit harness: scores every in-game painting. Not shipped UI. |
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
The screen renders `position: fixed` over everything, so it needs no portal.

### Wiring it into the game

1. In `src/App.tsx`, replace `{ui.forgeOpen && <ForgeModal />}` with the block
   above. `src/ui/Forge.tsx` (the timing game) can be deleted.
2. `targets` maps `priv.photos` to the painting images the game already has.
   `shared/world.js` `PAINTINGS` entries need an image URL or a colour field; the
   screen only needs something drawable in an `<img>`.
3. Add `forgeryThreshold` to the room settings (default 60), surface it in the
   lobby and send it in the snapshot. Server and `shared/` have no notion of it.

### Known, accepted for tonight

The likeness number is computed on the client and sent in the existing `forge`
action, which the server stores unvalidated. A player could send `quality: 100`
without painting. Fine for a party game; a ranked mode would need the stroke list
replayed server-side.

## Controls

- Pointer paints on the canvas, smoothed through quadratic midpoints. No pressure.
- Palette: 24 matte dabs in three columns. Picking a colour while the eraser is
  active switches back to NORMAL.
- THIN / NORMAL / THICK / ERASER. Radii 5 / 13 / 30 canvas px on a 1000px canvas,
  scaled with the sheet. The eraser has its own fixed width (34).
- Undo / redo buttons, `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`. CLEAR ALL wipes.
  `[` and `]` cycle brushes. `Escape` cancels.
- CANCEL arms on the first click when there is paint, so a misclick is not fatal.
- FINISH below the pass line does not close the screen; it explains the gap.
- CHANGE keeps the paint and re-scores against the new photograph.

## Standalone route (for the checker)

```
/?forge=1                        pass line 60, three demo references
/?forge=1&threshold=75           pass line 75
/?forge=1&targets=1              one reference, so CHANGE explains why it cannot cycle
/?forge=1&refs=<url>|<url>       your own reference images (pipe separated)
/?forge=1&target=<index|id>      which reference opens first
#forge?threshold=55              same thing in the hash
/?forgescore=1                   the 22-painting likeness audit
```

Readouts on the root element:

| Where | What |
| --- | --- |
| `[data-testid="likeness"]` text | `"71.7%"` |
| `.forge-root` `data-likeness` | `71.7` |
| `.forge-root` `data-coverage` | painted fraction of the canvas, 0-1 |
| `.forge-root` `data-strokes` | committed stroke count |
| `.forge-root` `data-threshold` | the pass line in force |
| `[data-testid="forge-notice"]` | the below-threshold message |
| `[data-testid="forge-result"]` | appears only when FINISH is accepted |
| `window.__forgeResult` | the last accepted `ForgeResult` |

Selectors: `[data-brush-id="thin|normal|thick|eraser"]`, `[data-color="<id>"]`,
`[data-action="undo|redo|clear|cancel|finish|change"]`, `[data-testid="forge-canvas"]`.

## How the likeness score works

It answers one question: how well did the player reproduce the colour masses they
went for? It is not "what fraction of the sheet did you cover", and nothing in it
reads a clock, stroke count or pointer speed, so the same paint always produces
the same number.

Both the reference photo and the paint layer are downsampled onto the same grid
(longest side 64 cells). The reference is clustered into 8 colour regions by
k-means. Then:

1. **Unpainted is not wrong.** A bare cell is not attempted and is left out of the
   judgement. Without this, honest partial work is capped by the area its masses
   cover while a flood collects a whole colour's share.
2. **Wrong paint is worse than nothing.** Paint clearly closer to a different
   reference region than to its own counts negative (`wrongPenalty`, 0.5).
3. **A mass you touched is scored by how much of it you covered.** A region
   attempted at 30% contributes 30% of its quality, so dotting does not pass.
   Breadth (`0.72 + 0.28 * attempted share`) docks you gently for the masses you
   never took on.
4. **Variety.** A mass with less than 20% of its area painted was brushed past,
   not attempted, so it is left out of the variety comparison entirely; without
   that threshold a single accidental touch into a neighbouring mass could zero
   the whole score. The multiplier is also floored at 0.4, so no unmodelled case
   can ever produce a dead screen. And if one blob genuinely serves every mass the
   player took on, no variety is demanded at all: the palette cannot express a
   difference there, so refusing the forgery would be punishing correct work. A sheet of one colour has zero colour spread
   and is held down by the floor and by base, whatever colour it is. That is what kills Ivory Black on dark paintings, where
   no colour test can call black wrong. Both sides of the comparison are measured
   at mass level, in the palette blobs a player could actually reach for: the blob
   nearest each attempted mass's centre against the blob nearest the colour the
   player actually put there. If every mass touched quantises to the same blob
   there is no variety to demand and the factor is 1, so painting more correct
   work can never score less.

5. **Per-mass ceiling.** Each mass's quality is normalised by what the palette can
   achieve on it, and paint that is exactly the blob a mass was reached for is
   never called wrong paint, so blocking a mass slightly over its edge does not
   undo it.

Colour distance is redmean through a Gaussian (`tolerance` 4.2): an exact match
scores 1.0, a hand-mixed near match around 0.75, a wrong colour near zero.

`score = 100 * clamp(base, 0, 1) * breadth * variety`, where `base` is the
attempt-weighted mean quality of the masses touched.

### Measured on all 22 in-game paintings

`artTexture(seed)` for every painting, scored with the shipped scorer:

| Scenario | min / median / max |
| --- | --- |
| flat fill, one per palette colour (528 fills) | 0.0 / 4.0 / 28.0 |
| scribble, random colour per cell | 0.0 / 0.0 / 1.5 |
| flood + one dab of a second colour | 0.0 / 0.0 / 26.6 |
| flood + stripes of a close second colour | 0.0 / 0.0 / 26.9 |
| three-band blocking-in, misplaced stripes | 0.0 / 0.0 / 45.1 |
| one mass blocked in correctly | 0.0 / 74.9 / 78.3 |
| one mass plus a 3% slip into its neighbour | 72.8 / 75.3 / 76.5 |
| two masses blocked in correctly | 0.0 / 82.6 / 84.1 |
| three masses blocked in correctly | 0.0 / 86.4 / 87.6 |
| full careful copy, palette-limited | 97.7 / 99.5 / 99.9 |
| hand-driven forgery attempt through real mouse events | 79.2 |

Painting more correct work never lowers the score: checked mass by mass on all
22 (1, 2, 3, 4 masses in order), zero paintings where adding a mass dropped the
number.

A correctly placed two-colour fill is not separated from a three-mass block-in on
purpose: both are honest partial work, and no pass line can sit between ranges
that overlap. What dies is paint with no placement, and paint with no variety.

## Tuning

`scoreLikeness({ reference, paint, options, analysis })` takes
`{ gridMax, tolerance, detailFloor, wrongPenalty, wrongMargin, distinctMargin, varietyFloor }`.
`analyzeReference()` caches the clustering when scoring the same photo repeatedly.

## Evidence scripts

```
npm run build
npx vite preview --port 5199 &
STAGE=a node scripts/forge-evidence.mjs   # blank, forgery attempt, detail pass, finish
STAGE=b node scripts/forge-evidence.mjs   # wrong copy, brush widths, eraser, undo/redo
STAGE=c node scripts/forge-evidence.mjs   # change target, pass line 90 blocks, pass line 45 passes
node scripts/forge-score-audit.mjs        # the 22-painting table above
node scripts/forge-fit.mjs                # layout at 1280x720 / 1600x900 / 1920x1080
```
