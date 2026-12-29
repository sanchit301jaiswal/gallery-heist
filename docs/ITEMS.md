# Tools as items

The reference starts every thief empty-handed: the first minute is a search, not
a loadout. This patch makes the tools physical objects you pick up, carry in
three slots, use from the inventory, drop for a teammate, and lose to the other
team.

## What the reference says (checked 29 Dec 2026)

- `tonticsgalleryheist.wiki/gameplay/tontics-gallery-heist-tools-and-items/` —
  five heist tools (Camera, Paint Supplies, Utility Knife, Tape, Canvas Roll),
  three access items (Brass Key, keypad sticky notes, Guard Keycard); tools are
  found in "drawers, side desks, the Director Room, and Security offices";
  "thieves only carry 3 items at once in inventory slots 1, 2, and 3"; X drops.
- `tonticsgalleryheist.wiki/gameplay/tontics-gallery-heist-controls/` — 1/2/3
  select a slot, X drops the held item, left click shoots/paints/cuts, mouse
  wheel frames the camera, walking lowers the camera. HUD: slots bottom-centre,
  collected keypad digits top-right.
- `tontics.org/tools-items/` — same eight items, and the explicit note that the
  sources disagree on the inventory limit ("One Steam screenshot shows a longer
  item row").
- Steam news, 22 Dec 2026 — item icons under teammates' portraits, a task menu
  that shows who holds what, "once one thief enters the correct code, teammates
  no longer need to enter it again", and collected notes shown in the position
  of the digit they reveal.

## Slot count: 3 (and why)

The reference does not settle it. Three sources state a number, and only one of
them is about the live build: the fan wiki says three slots (1, 2, 3) on three
separate pages (tools, controls, thief guide), while a single Steam store
screenshot shows a six-item row. Steam's own 22 Dec update notes mention an
"inventory box", so the longer row may be a preview or a newer UI.

I chose 3 because of what the cap does to the game, not because the wiki counts
as proof:

1. The heist needs four tools in sequence (camera, paints, knife, tape) and the
   rolled canvas takes a fifth slot at the moment you cut. With 3 slots no single
   thief can hold the whole job, so the crew has to split tools, drop them at a
   meeting point, and hand off - which is exactly the behaviour the wiki spends
   a whole section describing, and the only reason a second thief is useful.
2. With 7 slots one player carries everything and the hand-off, the search and
   the co-op all collapse. That is the opposite of the gap this patch fixes.
3. It is one constant: `SLOTS` in `shared/items.js`. If the real build turns out
   to use a longer bar, changing that number moves the HUD, the server checks
   and the prompts together.

The cost is real: a full bag blocks a cut ("No room for the roll - press X to
drop something"), and that message is the only thing teaching the mechanic. It
is in the prompt before you press E, not just in an error afterwards.

## Where the tools are

| Item | Drawer | Room | Locked? |
| --- | --- | --- | --- |
| Camera | reception desk | South Gallery, by the thieves' spawn | no |
| Paint Supplies | store cabinet | West Gallery | no |
| Utility Knife | vault safe | The Vault | brass key |
| Tape | side table | East Gallery | no |
| Brass Key | side cabinet | Atrium | no |
| Guard Keycard | guard locker | North Gallery, by the cell | no |
| Sticky Note x3 | office desk, chest of drawers (north), filing cabinet (south) | vault office / north / south | one behind the keycard |
| (empty) | chest of drawers | West Gallery | no |

Two searchable pieces are deliberately empty: a drawer that gives you nothing is
part of a search.

## How it works

- `shared/items.js` - item types, the slot count, the searchable furniture and
  what is inside it. `shared/locks.js` - the two locked rooms, their walls,
  their doors and which item opens which.
- `server/game.js` - `items` and `containers` maps rebuilt every round, four new
  intents (`search`, `take`, `drop`, `unlock`), and the old abilities gated on
  the item: photograph needs the camera, forge needs paints, cut needs the knife
  *and* a free slot for the roll, tape needs tape. Same actions, one path - the
  ability did not survive alongside the item.
- A sticky note takes no slot. Taking one pins its digit to the private state and
  the HUD, which is what the reference does.
- The snapshot carries only items that are visible: on the floor, or inside a
  drawer somebody has opened. An unsearched drawer ships nothing, so a client
  cannot read the loot table out of the state.
- `src/game/items.tsx` - the furniture, the loose tools, the two door leaves.
  Every material is module-level and the component is memoised on a small
  signature: a fresh `MeshStandardMaterial` per frame makes three.js recompile
  its shader, which under a software renderer eats the whole frame budget.
- `src/ui/Hud.tsx` - the item bar bottom-centre (1/2/3, X to drop), the pinned
  keypad digits top-right, the camera viewfinder while the shutter is held, and
  the item short-codes under each portrait in the roster.

## Integrating with the keypad and the cell

The keypad and the cell puzzle are being built separately. The seams:

- A lock is `{ id, kind, item, name, room, hinge, leaf, swing, sign }` in
  `shared/locks.js`. A keypad lock is `kind: 'keypad'` with a `code` instead of
  an `item`; `Room.act('unlock')` is the one place that opens a door, and it
  should take a `code` argument the same way it takes an item now.
- Collected digits live in `p.digits` (`{pos, digit}`) and ship in the private
  state as `digits`. That is what a keypad UI should read.
- `Room.openLocks` is a Set of open lock ids; `moveTo(..., open)` skips the door
  collider when its id is in that set. Any new door needs the same treatment or
  it will be walk-through-able while still reading as locked.

## Verification

Headless, `node scripts/items-test.mjs` - 26/26: spawn empty, unsearched
drawers ship nothing, photo refused bare-handed, search reveals, take, drop,
another player takes the same instance, three slots fill, a fourth is refused,
the roll needs a slot, the vault refuses a bare hand and opens to the brass key,
a shut door blocks the corridor and an open one lets you through, notes pin a
digit without a slot, reset puts everything back, snapshot serialises the same
twice.

Browser, `node scripts/items-proof.mjs` against a built `dist` on :3001 - see the
report. This box has one CPU and 2 GB, so screenshots cost ~10 s each and a
second Chrome in the same match dies; the proof drives one browser and two
socket clients.

Not verified:
- The full heist loop through the browser with all four tools (photo -> forge ->
  cut -> tape -> bank). It is verified at the rules level in `items-test.mjs`
  (gating and the roll's slot) but not driven end to end through the UI.
- The vault and office interiors have never been seen on screen: the rooms,
  ceilings, doors and props exist and collide, but no screenshot has been
  checked, and the door swing angle is a guess.
- Camera framing (mouse wheel) from the reference is not implemented; the
  viewfinder is a hold-to-shoot overlay on the existing photo action.
- Keypad notes are pinned but nothing consumes them yet - the keypad door is the
  other agent's patch.
