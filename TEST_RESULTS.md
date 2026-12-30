# Test results

Only what was actually run, with the real output. No claimed results.

## 1. Rules test — `node scripts/mechanics-test.mjs`

Pure `Room` class, no browser, deterministic. Last run: **30 passed, 0 failed**.

Covered: match start with one thief and one officer, timer countdown, photograph refused
out of range, photograph accepted and raises suspicion, forge refused away from a table,
forge accepted with a quality value, swap replaces the original and gives the thief the
original, security inspection detects the forgery and scores, arrest refused without
evidence, arrest refused does not detain, rehang restores the original and scores and takes
the carried work off the thief, carrying a work into the EXIT banks its full value, banked
painting marked stolen, arrest with evidence detains and scores, a detained thief does not
move, thieves win at target, security wins on time, rematch resets the round, room refuses a
ninth player.

## 2. Multiplayer end-to-end — `node scripts/e2e.mjs`

Two separate Chrome processes (separate user-data dirs, so two independent sessions) plus a
node `socket.io-client` bot. Last run: **10/10 checks passed**.

```
PASS  room created, six-character code  — RZV6HF
PASS  second browser joined the same room  — {"n":2,...}
PASS  match started  — playing
PASS  all clients in one match  — Sanchit:thief, Riya:security, Bot:thief
PASS  client A walks (server position moved)  — 4.88m keys=w
PASS  client B receives A's position  — {"x":-6.4,"z":9.72}
PASS  client B walks
PASS  client A receives B's position  — {"x":-6.4,"z":-21.42}
PASS  node bot is in the same match
PASS  canvas has a live webgl context  — {"w":870,"h":544}
```

Console: no page errors on either client; the only console error is a 404 for the favicon.

Screenshots from that run: `02-lobby`, `03-lobby-two-players`, `04-game-start`,
`05-a-walked`, `06-b-walked` (in /downloads/shots).

## 2b. Production build — same e2e against `dist`

`npm run build` then `node server/index.js` (serves dist + socket.io on :3001), e2e pointed at
http://127.0.0.1:3001: **10/10 checks passed, zero console errors.**

```
PASS  match started  — playing
PASS  client A walks (server position moved)  — 7.90m keys=w
PASS  client B receives A's position  — {"x":2.4,"z":5.6}
PASS  client A receives B's position  — {"x":2.4,"z":-20.32}
PASS  canvas has a live webgl context
--- console errors --- none
```

This is how the Express 5 crash was found: `app.get('*')` throws at startup once dist/ exists,
so the deployed server would have died on boot. Fixed with a fallback middleware.

## 2c. Static / host-authoritative build — `node scripts/peer-test.mjs`

No server running at all, two separate Chrome processes, `?static=1` selects the PeerJS
transport, the host tab runs the Room class. **5/5 checks passed.**

```
PASS  host tab creates a room without a server  — HBT4JR
PASS  guest joins the host room over PeerJS  — {"n":2}
PASS  match starts with the host as authority  — playing
PASS  guest moves and the host simulates it  — 6.36m
PASS  host sees the guest at the same place  — {"x":6.4,"z":-20.96}
```

This used PeerJS's public broker and real WebRTC data channels between two browser processes.

## 2d. Thief interaction through the real UI — `node scripts/ui-loop.mjs`

**3/3.** Walked the character to a painting, the HUD prompt appeared, holding E completed the
action, inventory went to 1 photograph, suspicion to 16, toast "Photograph secured".

## 2e. Crowd cover and suspicion balance (headless)

Part of `scripts/mechanics-test.mjs`, now **35/35**:
crowd counted as cover (3 visitors within 4.2 m -> cover 3); the same evidence that
arrests a lone suspect is refused when they are standing in that crowd; cover drops to 0
when the crowd moves away and the arrest then succeeds; suspicion fades 8.0 in 2 s alone
versus 29.0 in the same 2 s in a crowd of 3. Crowd size scales with the roster: 8 visitors
at 2 players, 20 at 8 players.

## 2f. Security loop through the real UI - `node scripts/ui-security.mjs`

**4/4.** Joined as security, walked to a north-gallery painting, the HUD prompt read
"Inspect the work", holding E completed the 2.1 s action and the toast reported
"Authentic work"; standing next to the thief with zero suspicion produced no arrest prompt.

## 2g. Smoke test after module integration - `node scripts/smoke.mjs`

**Pass.** Loads the built bundle, creates a room, a bot joins, the match starts, 2 players and
8 visitors are in the snapshot, zero page errors. Run after dropping in the audio module and
after every art-direction change.

## 3. Visual checks

Screenshots were inspected, not just captured. This is how the following were found and
fixed: painting canvases hidden behind their own frame geometry, gold frames rendering
black at LOW quality with no environment map, and a spawn point inside a pedestal collider.

## 4. Not tested

- Frame rate on real hardware. The test box has no GPU: Chrome falls back to SwiftShader and
  renders at a few FPS. The 20 Hz simulation is decoupled from rendering, which is why the
  gameplay tests still pass, but **no performance claim is made**.
- Reconnection end to end.
- The forgery minigame and the arrest/inspect flows through the real UI (rules are tested;
  the UI path is not).
- Any deployment, because no host credentials exist yet.
- The audio module on real speakers. Its own specialist measured 14/14 checks on captured PCM;
  nobody has listened to the in-game mix, so the balance is unjudged by ear.
- The arrest prompt with real evidence through the UI. The arrest rule itself is covered in the
  rules test including crowd cover; the prompt path is the same code as inspect.
- Frame time with post-processing enabled. Bloom and SSAO initialise and render correctly in
  the screenshots at HIGH; the software renderer here cannot tell us what they cost on a GPU.

## Deploy verification (GitHub Pages, live URL)

Run against https://sanchit301jaiswal.github.io/gallery-heist/, not a local server.

| Check | Result |
| --- | --- |
| Page loads, title "The Great Gallery Heist" | pass |
| Menu renders, name field present | pass |
| Create room over the public PeerJS broker | pass (room codes H8FZSH, 4NMP7A, RQHND2) |
| Second independent browser process joins the code | pass, lobby reads 2/8 players |
| Host starts the match, HUD mounts | pass |
| 3D scene renders on the host | pass (screenshot pages-live.png, canvas 1280x800) |
| Console / page errors, both clients | none |
| Two pages in ONE browser process | canvas stays 300x150 and the frame is black. Reproduced twice. Not a product bug: the same URL with two separate processes renders. Cause is the headless software GL context, which is shared inside one browser process. |

Not tested: a real GPU, real phones, and two players on different networks.

## 7:05pm, on the live URL (sanchit301jaiswal.github.io/gallery-heist)

Deployed bundle index-DMXvUxFF.js, gh-pages 6ebbb57, Pages build for that commit reported "built".

| Check | Result |
| --- | --- |
| Two independent browser processes: host creates, guest joins by code | pass, lobby reads 2/8 |
| Host starts, both clients mount the HUD | pass, canvases 1280x800 and 900x700 |
| Host closes its tab, guest's outcome | pass: back on the menu within 6s, no frozen board, no errors |
| Knife: four edges dragged from the gold ring to the green ring | pass 6/6, each drag advances exactly one edge, fourth completes the cut and the roll is carried |
| Forge screen opens at a table and scores painted strokes | pass, refused below the pass line as designed |
| Rules against the real Room class | 35/35 (behavioural detection, arrest budget, wrong arrests, charge, grab/carry/cell, cut/tape/throw, host settings) |

Not tested tonight: a real GPU, real phones, two players on different networks, the cell escape puzzle (not built), keys and keypad (not built), the camera viewfinder (not built).

## 7:16pm - overlay pause and the long painting run

Change: the canvas now takes `frameloop="never"` while the forge screen or the knife overlay is up (`src/App.tsx` passes `ui.forgeOpen || ui.cutOpen`, `src/game/Scene.tsx` sets the prop). Nothing else about the sim changed.

`scripts/forge-stress.mjs` (headless, low quality, one live room + security bot, 14 full-width thick strokes):
- PASS  walked to a painting, photographed it, reached the table, opened the forge
- PASS  14/14 strokes drew without the tab dying (the earlier report was a crash after about 8 full-width strokes). Likeness after blocking in 14.2%.
- UNPROVEN  the loop actually parking: `scripts/pauseprobe.mjs` read `window.__dbg.frames` while the overlay was forced open through the debug hook and the counter kept rising, but the overlay never mounted in that run (`window.__ggh.setForgeOpen(true)` did not produce `.forge-root`), so the measurement says nothing either way. Not claimed as working.

Clock: `timeLeft` is server-owned and read from the snapshot; the probe saw it step 287.7 -> 285.5 -> 283.3 across the overlay, i.e. no jump, but that run had no overlay mounted either.

## 7:26pm - sit and stare: the peer transport was dropping the verbs

Root cause: `src/net/peerTransport.ts` implemented `sendInput(x, z, yaw, run)` with four parameters, so the fifth argument the scene sends (`{ stroll, jump, posture }`) was dropped before it left the browser. The socket transport had five. GitHub Pages runs the peer transport, so sit, stroll, stare and jump were dead on the live site and fine in every local socket test.

Fix (commit ff6a27d): five-parameter `sendInput` spreading the extra object into the `{t:"input"}` message, plus the delivered file's missing `sendSettings` and its `case 'settings'` handler restored (the second hand-shipped peerTransport.ts in a row that arrived without the settings path).

Evidence:
- built bundle `index-BgtLB1br.js` contains `sendInput(e,t,i,r,s={})` on both transports, spreading `...s`
- `scripts/peer-verbs.mjs`, two separate Chrome processes, peer transport active (`transport: peerjs`): stroll PASS (authority saw `tell.strolling` true then false), jump PASS (authority saw jump peak 1.0). Stare FAIL only because the guest stood more than 4.2m from any painting at that spot.
- `scripts/sittest2.mjs`, socket dev build, at vb4, vb5 and vb11: 12/12 samples with the client on `sit` and the server snapshot on `sit`, seat ids vb4-2, vb5-1, vb11-2.

Earlier headless probe of the pause is still unproven (see 7:16pm).

## 9:42pm - the crowd was standing inside itself

Diagnosis from shared/crowd.js: every visitor had its own route (no shared path), but
the separation pass only nudged *walkers*, used a 0.66 m radius (narrower than two
people) and was uncapped, and visitors arriving at a station snapped exactly onto it.
Measured over two simulated minutes at 100 visitors: the closest two standing visitors
were 0.02 m apart, i.e. the same body. That is the swarm.

Fix: one deterministic separation pass over every pair who is not seated, 0.9 m radius,
capped at 0.09 m per tick, with a derived direction for exactly-coincident pairs so they
cannot stay welded; a stable per-visitor offset so two people never aim at the same
square metre; talkers stand off their station by that offset; the "arrived" radius widened
so a shove cannot stop anyone settling into a stare or a conversation.

scripts/crowd-separation-test.mjs: 7/7 - same seed gives the same crowd, closest standing
pair 0.82 m, 15 staring / 14 seated / 16 talking / 55 walking, nobody out of the building,
count exact. Suites unchanged: rules 69/69, items 26/26, cell 43/43, eight-socket PASS.
Screenshot: /downloads/shots/crowd-separated.png.

## 4:40am - end screen, crowd panic, nine-piece cell

End screen: the room now records WHY a round ended (`endReason`: target, jailed, clock, fired) and the
results screen says it in a sentence - "The clock ran out with 0 of 3 out the door. The gallery held."
- alongside the winner, both team counts, the per-player table and the host's Rematch button.
rules-test 73/73 asserts all three win reasons; scripts/end-screen.mjs drives a real 3-minute match in
a browser and reads the screen back: state ended, winner security, reason clock, the sentence present,
Rematch present, zero page errors. Screenshot: /downloads/shots/end-screen.png.

Crowd panic: a wrong arrest scares the visitors near it away for ~6s, then they drift back. Applied on
the server (cover changes with it) and broadcast as a `panic` event the client applies to its own copy
of the crowd. crowd-separation-test 9/9: 18 of 19 visitors within 9m moved away while the rest of the
gallery carried on.

Cell puzzle is 3x3 now (nine pieces, one hole), matching the reference's December update. Grid constant,
scramble length, solver, CSS grid and the tests all follow the one number. cell-test 43/43.

## Host migration (built, tested, NOT deployed)

When the host's tab dies the round used to die with it. Now a surviving client takes the room over.

- `Room.restore(snapshot, hostId)` rebuilds the round from the last snapshot: players and seats,
  paintings and their states, the clock, the scores, the crowd seed and clock, containers, locks,
  loose rolls, held tools. Private state (photos, forgeries, pinned digits) is not in the snapshot, so
  it arrives afterwards through `restorePrivate()`.
- The claim uses the broker as a mutex: the room's peer id IS the code and only one peer can hold it,
  so a second claimant gets `unavailable-id` and goes back to joining. Split brain is impossible at
  that step rather than merely unlikely.
- A generation counter per connection attempt keeps a late close event from a dead link from tearing
  down the new one. Without it a survivor would connect to the new host and then have its own stale
  handler drop it again - which is exactly what the first browser run did.
- Survivors stagger their claims by their seat index, so the first in line takes it and the rest follow.

Proof:
- `scripts/handover-test.mjs` 17/17 at the Room level: clock, score, seats, carried roll, empty frame,
  tool in a guard's hands, searched drawer, opened vault, roll on the floor, crowd seed and clock,
  private state, and the round still resolving (a roll banks) ten seconds after the handover.
- `scripts/handover-ui.mjs`, three real Chrome processes, host killed with SIGKILL: survivor took over
  in 10 s, both guests still in their seats, same host id on both, clock still moving on both, no
  error banners, no page errors.
- Four-player variant (host + 3 guests, SIGKILL): recovered in 8 s with a new host and the two guests
  sampled were seated and ticking. The run hung while reading the third guest's page, so the
  all-survivors assertion did not print. Treat four-player as recovered-but-not-fully-asserted.
- Suites unchanged: rules 73/73, items 26/26, cell 43/43, crowd 9/9, solo 10/10.
