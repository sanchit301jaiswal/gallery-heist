# Architecture

## Stack

- **Client**: React 18 + TypeScript + Vite, Three.js via @react-three/fiber.
- **Server**: Node + Express + Socket.IO, authoritative over all game state.
- **Shared**: `shared/world.js` (layout, colliders, paintings, spawns) and `server/game.js`
  (the `Room` class) are plain ES modules with no Node-only imports, so the same code can
  run in the browser later.

## Layout of the code

```
shared/world.js       world geometry, colliders, painting list, spawns, collision maths
server/game.js        Room: membership, teams, rules, tick, snapshots, events
server/index.js       socket wiring, room registry, 20 Hz loop, static serving
src/net/types.ts      the Transport interface (the seam)
src/net/socketTransport.ts   socket.io implementation of it
src/net/index.ts      getTransport() — the one place the app asks for a transport
src/store.ts          live game state + tiny subscription store + toasts
src/game/Scene.tsx    canvas, lights, actors, controller, interaction
src/game/Museum.tsx   floors, walls, ceilings, atrium, paintings, props, cameras
src/game/characters.tsx  procedural low-poly humanoid with limb animation
src/game/textures.ts  procedural marble, wood, plaster, carpet, artwork, plaques, env map
src/game/input.ts     keyboard/mouse state, camera orbit
src/game/audio.ts     WebAudio ambience and effects (no asset files)
src/ui/*.tsx          menu, lobby, HUD, forgery minigame, results
```

## Authority model

The server owns everything that matters: room state, teams, positions, painting states,
suspicion, timer and score. Clients send **intents** (`input`, `act`), never results.

- Movement: the client integrates the same `moveTo()` collision function for prediction and
  sends its direction at 20 Hz; the server integrates at a fixed 20 Hz and broadcasts a
  snapshot every tick. The client nudges itself toward the authoritative position and snaps
  if it drifts more than 1.6 m.
- Actions are validated server-side on distance, role, inventory and cooldown
  (`Room.act`). A client cannot photograph, forge, swap, inspect, restore or arrest out of
  range or without the required item.
- The simulation runs on a fixed 20 Hz interval on the client and a fixed 50 ms tick on the
  server, both independent of the render frame rate.

## Wire protocol

Client → server: `create`, `join`, `rejoin`, `team`, `color`, `ready`, `start`, `rematch`,
`leave`, `input {x,z,yaw,run}`, `act {kind, ...}`.

Server → client: `joined {id, code, you}`, `state` (full snapshot, 20 Hz), `me` (private
inventory, only when it changes), `events` (photo/swap/bank/arrest/inspect/restore/end),
`err {message}`.

A full snapshot is ~2 KB for 8 players. At 20 Hz that is ~40 KB/s per client, which is fine
for this scale and keeps the client logic trivial.

## The transport seam (for the static/GitHub Pages build)

`src/net/types.ts` defines `Transport`: create/join/rejoin, team/colour/ready/start/rematch,
sendInput, sendAction, and an `on()` subscription for `joined | state | me | events | err |
status`. Nothing above it knows Socket.IO exists.

The public static build uses `src/net/peerTransport.ts` (built, tested, 5/5 — see
TEST_RESULTS.md). It works like this:

- The room host's browser becomes the authority. It imports `Room` from `server/game.js`
  directly (it is browser-safe) and runs the same 50 ms tick with `setInterval`.
- Room code = a prefix of the PeerJS peer id (e.g. `GH-ABC123`), so joining is
  `new Peer('GH-' + code)` and the host answers on its own connection.
- Host → guests: broadcast the same `state` / `events` messages over data connections.
- Guests → host: the same `input` / `act` messages.
- `getTransport()` returns the peer transport when `import.meta.env.VITE_STATIC_BUILD` is set
  (or `?static=1` in the URL), so no other file changes.
- Peer ids are `ggh-<CODE>`, so a guest joins by dialling the host's peer id derived from the
  room code. The host answers on one data channel per guest and fans the same messages out.

Known limit: if the host closes the tab the match ends. That is acceptable for this build and
should be stated in the UI, not hidden.

## Rendering notes

- Materials are `MeshStandardMaterial` with a procedural PMREM environment so the gold
  frames and marble have something to reflect.
- One shadow-casting directional light (the skylight) plus non-shadow fill lights keeps the
  light count low.
- Artwork, marble, wood and plaster are generated on a 2D canvas at runtime and cached by
  seed, so there are no image assets to load or license.
- Quality presets change shadow map size, pixel ratio, environment, dome, dust and
  post-grade overlays.
