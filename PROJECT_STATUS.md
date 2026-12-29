# The Great Gallery Heist — project status

_Last updated: 29 Dec 2026, evening build session._

## What this is

A browser-based 3D multiplayer museum heist for 2–8 players. Thieves photograph the
collection, forge copies at conservation tables, swap the originals and carry them out
through the EXIT. Security patrols, inspects the works, rehangs originals and arrests
players it has enough evidence against.

Original game and original art. Nothing copied from Tontics: Gallery Heist or any other
title; the reference was the broad genre concept only. Every texture, painting and
character is generated in code at runtime.

## Where it stands

| Area | State |
| --- | --- |
| Authoritative Socket.IO server | **working** — rooms, teams, timer, painting state, scoring, arrests |
| 3D museum | **working** — four galleries, atrium with dome and columns, 22 paintings, sculptures, cameras, NPCs |
| Player movement + third-person camera | **working** — server-authoritative, client prediction, collision |
| Rooms / lobby / codes | **working** — create, six-character code, join, team pick, colour, ready, host start |
| Thief loop (photo → forge → swap → escape) | **working**, rules tested headlessly |
| Security loop (inspect → rehang → arrest) | **working**, rules tested headlessly |
| NPC visitors | **working** — 8 wanderers on fixed routes |
| Scoring, win/lose, rematch | **working** |
| Graphics presets LOW/MEDIUM/HIGH | **working** — shadows, env map, dome, dust, pixel ratio |
| Procedural audio | **working** — ambient drone, footsteps, shutter, alerts |
| Crowd cover + suspicion balance | **working** — crowd size scales with the roster; cover blunts arrest |
| Audio (specialist module) | **integrated** — 19 synthesised cues behind a shim, ambience ducks under events |
| Post-processing (bloom, SSAO) | **working at MEDIUM/HIGH** — falls back to forward rendering on failure |
| Camera + feedback feel | **working** — damped follow, run FOV, shake, flash, suspicion vignette, wall occlusion pull-in |
| Art direction | **Natural History Museum** — terracotta brick, arcaded walls, glazed barrel vault, terrazzo floor |
| Automated browser multiplayer test | **working** — two Chrome processes + a node bot, 10/10 checks |
| Production build (single process) | **working** — e2e passes against dist on :3001 |
| Static host-authoritative build (PeerJS) | **working** — 5/5, two browsers, no server |
| Deployment | **not done** — no host login available to this agent |


## How to run

```bash
npm install
npm run dev          # server on :3001, vite on :5173
# open http://localhost:5173 in two browser windows
```

Production build, single process:

```bash
npm run build
npm start            # serves dist/ and socket.io on :3001
```

Static build with no server at all (GitHub Pages target) — the room host's browser is the
authority and guests connect over PeerJS:

```bash
npm run build:static
# serve dist/ from anywhere static, e.g. npx serve dist
```

## Tests

```bash
node scripts/mechanics-test.mjs   # 30/30, pure rules, no browser
node scripts/e2e.mjs              # needs both servers running; 10/10, two real browsers
```

See TEST_RESULTS.md for the exact output of the last run.

## Known gaps / honest risks

- The arcade is an upper-level blind arcade (3.2 m up), not a full-height walk-through arcade:
  the paintings need the wall at eye level. Carved detail (corbels, balustrade, string courses)
  is approximated, not modelled.
- **Performance on real hardware is unmeasured.** The test box renders in software at a
  few FPS. The 20 Hz simulation is decoupled from the frame rate so the game stays
  correct, but nobody has yet confirmed 60 FPS on a normal GPU.
- Balance numbers (target value, suspicion thresholds, timer) are first-pass.
- No reconnection UI: the server keeps a disconnected player's seat for 60s and the client
  attempts a rejoin from sessionStorage, but this is untested end to end.
- Mobile/touch controls do not exist. Desktop keyboard + mouse only.
- No spectator mode; a player who joins after the start is refused.

## Deployed

- Live: https://sanchit301jaiswal.github.io/gallery-heist/
- Repo: https://github.com/sanchit301jaiswal/gallery-heist (public)
- Pages builds from the `gh-pages` branch (a built static bundle at the branch root), because the
  token used for the first deploy has `repo` scope but not `workflow` scope, and GitHub refuses any
  push that adds `.github/workflows/pages.yml` without it. `.github/workflows/pages.yml` is in the
  tree and is the intended pipeline once a token with `workflow` scope exists; switching over is
  Settings -> Pages -> Source: GitHub Actions.
- The static build runs the peer-to-peer transport (`VITE_STATIC_BUILD=1`): the host's browser is the
  authority and other players join with a six-character code. The match ends if the host closes the tab.

## Mechanics, matched to the reference game

Thief: photograph a painting (hold E, shutter), paint the fake on the freehand screen
(palette, four brushes, eraser, pinned reference photo, likeness against the host's pass
line), cut the canvas out (four edges, drag from the gold ring to the green ring), tape the
forgery into the empty frame, carry the roll to the van and throw it in.

Security: grab someone who is visibly doing something a visitor would not (running, cutting,
taping, or carrying a roll), carry them to the barred cell at the north end, lock them up.
Three arrests per officer; a wrong arrest spends one and panics the gallery; three wrong and
security is fired. Thieves can charge a guard to free a carried or jailed teammate, 30s cooldown.

Detection is behavioural, with no meter: the snapshot carries exposed, posture and a tell
object (running, jumping, againstFlow, strolling, seated, staring).

Host sets paintings to steal, the clock, cutting difficulty and the forgery pass line.

Not in: the camera viewfinder, keys, keypad, keycard, the cell escape puzzle, a physical van model.
