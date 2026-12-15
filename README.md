# Pixel Route 1

A small top-down pixel game in the style of the Game Boy Pokémon titles: you
walk a sprite around a tile map, tramp through tall grass, and talk to people.
No build step, no dependencies — open `index.html` in a browser.

## Controls

| Action | Keys |
| --- | --- |
| Walk | Arrow keys or WASD |
| Run | Hold Shift |
| Talk / confirm | Z, Space or Enter |

On a touch device an on-screen D-pad and A/B buttons appear instead.

## What's in it

- **Grid movement.** You step tile to tile rather than sliding freely. Tapping a
  new direction pivots you on the spot first, exactly like the originals.
- **Sprite animation.** Four facings with a two-frame walk cycle, alternating
  each step.
- **Tall grass.** Its blades are drawn over your legs so you wade through it,
  and there's a chance of a wild encounter on every step.
- **Signs, doors and NPCs.** Face one and press Z. NPCs turn to look at you.
- **A scrolling camera** that follows you and stops at the edges of the map.

## How it's put together

Everything renders to a 240x160 canvas — the GBA resolution — which is then
scaled up by a whole number. That is what keeps the pixels square and crisp
instead of blurry.

| File | Contents |
| --- | --- |
| `js/pixel.js` | Character art and the code that bakes it into sprites |
| `js/tiles.js` | The 16x16 terrain tiles, drawn procedurally |
| `js/world.js` | The map, its collision rules, and the interactive entities |
| `js/game.js` | Input, movement, camera, rendering and the game loop |

### Editing the art

Characters are written as rows of palette keys, so you can redraw them in place:

```js
'..KSKBBBBBKSK...'   // '.' is transparent; every other letter is a palette entry
```

A body is 13 rows, and the bottom three rows come from a leg set — one body
serves the whole walk cycle. `buildCharacter()` bakes a full sheet (four
facings x three poses) from a palette, which is how the NPC is the same art in
different colours. Row lengths are validated at load, so a mistyped row throws
an error instead of quietly drawing a corrupted sprite.

### Editing the map

`MAP` in `js/world.js` is just an array of strings, one character per tile:

```
.  grass      ,  tall grass   -  path     *  flowers
#  tree       ~  water        o  rock     f  fence
=  signpost   R  roof         w  wall     W  window    D  door
```

Add a tile character to `SOLID` to make it block movement, and to `tileImage()`
in `js/game.js` to give it a look. Signs, doors and NPCs live in `ENTITIES`
alongside the lines they say.

---

# SALIENT — combined-arms WW2 tactics

A second game lives in [`salient/`](salient/): a real-time tactics game set in
the Normandy bocage in 1944, with direct control of any unit. It runs in the
browser with no build step and no dependencies. Run `npm start` and open
<http://localhost:3000/salient/>, or serve the folder any other way.

- **Every soldier is simulated.** Each one tracks ammunition, magazines, grenades,
  stance, suppression, wounds, rank and kills. Men take cover behind walls,
  hedgerows, sandbags and wrecks, and they garrison buildings.
- **Every vehicle is too.** Armour differs on the front, sides, rear and turret,
  and penetration depends on the angle of impact, so shots can ricochet. A hit
  can break a track, wreck the engine, jam the gun or the turret, kill crew or
  cook off the ammo rack. Crews bail out of burning tanks. An abandoned vehicle,
  your own or the enemy's, can be re-crewed by any infantry.
- **Big procedural battlefields.** Each seed generates a fresh map, dozens of
  screens across at full zoom, with villages, churches, farms, bocage fields, woods,
  orchards, a river with bridges and a ford, roads, trenches and wire.
  Buildings collapse, trees fall, and craters and tank tracks stay on the ground.
- **AI commanders on both sides.** They buy units, assign squads to objectives,
  dig in, and call artillery and air strikes. On the *Massive Front* size an
  allied AI commander fights beside you.
- **Your tools.** Reinforcements for command points, rally points,
  artillery, smoke, recon flights and dive bombers. Press `Q` to drive and gun a
  tank yourself or aim a rifleman. Press `F1` in game for all the controls.

| File | Contents |
| --- | --- |
| `salient/js/map.js` | Map generation, navigation grid, line of sight |
| `salient/js/art.js` | Procedural terrain, buildings, trees and vehicle sprites |
| `salient/js/units.js` | Soldiers and vehicles: movement, AI, weapons, damage |
| `salient/js/combat.js` | Bullets, shells, armour penetration, grenades, explosions |
| `salient/js/ai.js` | Squad and commander AI |
| `salient/js/game.js` | Simulation loop, spotting, objectives, economy, input |
| `salient/js/render.js` / `ui.js` | Drawing and interface |
