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
