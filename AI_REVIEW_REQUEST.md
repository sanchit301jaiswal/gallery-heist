# Review request

Context for an independent reviewer. Read PROJECT_STATUS.md and ARCHITECTURE.md first.

## What I want reviewed, in priority order

1. **Netcode correctness.** `server/game.js` + the controller in `src/game/Scene.tsx`.
   The server integrates movement from client-sent directions at a fixed 20 Hz and broadcasts
   a full snapshot each tick; the client predicts with the same collision function and nudges
   toward the server position (snap above 1.6 m). Is there a failure mode that produces visible
   rubber-banding or a desync that the snap threshold hides? What breaks with 8 players on a
   poor connection?

2. **Rule exploits.** Read `Room.act`. Can a client trigger a state that should be impossible:
   two thieves banking the same painting, a swap while another thief already carries that
   painting, an arrest landing on a player who has already been rehung, a restore that
   duplicates score, a painting that becomes both stolen and restored? The action cooldown is
   350 ms and is global per player.

3. **Host-authoritative migration.** `src/net/types.ts` is the seam; the plan is that the
   room host's browser imports the same `Room` class and runs the tick, with PeerJS data
   channels instead of Socket.IO. What in the current client design assumes a remote server
   and would break when the authority is in the same tab (timing, ordering, snapshot
   identity, the `me` private-inventory message)?

4. **Performance.** `src/game/Museum.tsx` renders every wall, pilaster, cornice, painting and
   prop as its own mesh (a few hundred draw calls) with one shadow-casting light. What would
   you do first for a mid-range laptop: instancing, merging static geometry, texture atlases,
   or fewer lights? Be specific about what to merge and what must stay separate.

## What not to suggest

- Do not suggest adding a physics engine; collision is deliberately a 2D circle-vs-AABB pass
  against a hand-authored collider list, and it is the reason the server can run the same
  simulation cheaply.
- Do not suggest downloaded glTF characters or textures. Everything is generated in code on
  purpose: no assets to license, nothing to host, and the whole game ships as one bundle.
- Do not suggest TypeScript strictness cleanups; `strict` is off by choice for speed.

## What has actually been verified

Only what is in TEST_RESULTS.md. Do not assume a feature works because it exists in the code.
