# Football Simulator

A 3D football game for the browser, built for a controller. It is being rebuilt from scratch in six stages; see [PLAN.md](PLAN.md).

**Stage 1 is done:** one player who moves properly, on a full pitch in a stadium.

## Play

| Action | Keyboard | Xbox | PlayStation |
|---|---|---|---|
| Move | W A S D / arrows | LS | L stick |
| Walk | hold X | LS half way | L stick half way |
| Sprint | Shift | RT | R2 |
| Jockey (stay square, shuffle) | C | LT | L2 |
| Change camera | V | View | Create |
| Restart drill | R | D-pad up | D-pad up |
| Pause | Esc | Menu | Options |

Free training gives you the whole pitch. Movement drills are three timed courses with medals. Cameras: Tele Broadcast, Broadcast, Co-op, End to End, Pro.

## Run it

```bash
npm install
npm run dev
```

`npm test` checks movement feel and animation quality without graphics. `npm run build` makes the production build.

## How it works

| Folder | What it does |
|---|---|
| `src/sim` | Movement physics at 120 Hz. Humans and AI will share the same controller input. |
| `src/anim` | Motion matching over 276 clips (and their mirror images), smooth transitions, foot locking |
| `src/render` | Player, kits, pitch, stadium, lighting, cameras |
| `src/game`, `src/ui`, `src/input` | Modes, drills, menus, HUD, controller and keyboard |
| `tools` | Python pipeline that builds the player and animation data |

To rebuild the assets: `pip install numpy scipy pillow`, `tools/fetch.sh`, then `npm run assets`.

## Credits

- **Motion capture:** The data used in this project was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu). The database was created with funding from NSF EIA-0196217. BVH conversion by Bruce Hahne.
- **Player body:** [MakeHuman](https://github.com/makehumancommunity/makehuman) base mesh and targets, CC0.
- **Sky:** Kloofendal 48d Partly Cloudy (Pure Sky), [Poly Haven](https://polyhaven.com), CC0.
- **Libraries:** three.js (MIT), postprocessing (Zlib), n8ao (CC0). Fonts: Barlow and Barlow Condensed (OFL).

All clubs, crests, sponsors and players are invented.
