# Football Simulator

A 3D football game for the browser, built for a controller. It is being rebuilt from scratch in six stages; see [PLAN.md](PLAN.md).

**Stages 1 and 2 are done:** players who move properly, a real ball, passing, shooting, team-mates, defenders and a goalkeeper.

## Play

| Action | Keyboard | Xbox | PlayStation |
|---|---|---|---|
| Move | W A S D / arrows | LS | L stick |
| Walk | hold X | LS half way | L stick half way |
| Sprint | Shift | RT | R2 |
| Ground pass | J | A | ✕ |
| Driven pass | E + J | RB + A | R1 + ✕ |
| Through ball | I | Y | △ |
| Lobbed through ball | Q + I | LB + Y | L1 + △ |
| Lob, or cross from wide | L | X | □ |
| Shot, volley or header | K | B | ○ |
| Finesse / chip / power shot | E + K / Q + K / Q + E + K | RB + B / LB + B / LB + RB + B | R1 + ○ / L1 + ○ / L1 + R1 + ○ |
| Low shot | K, then K again | B, then B again | ○, then ○ again |
| Shield the ball, or jockey | C | LT | L2 |
| Knock the ball on | F | RS | R stick |
| Switch player | Q | LB | L1 |
| Change camera | V | View | Create |
| Restart | R | D-pad up | D-pad up |
| Pause | Esc | Menu | Options |

Hold a kick button to fill the bar and let go to strike. Aim with the stick: assist only nudges you (at most 10° on passes and 5° on shots). Assisted and Manual are in settings.

**Modes:** attack v defence (choose team-mates, defenders and keeper), free training, and six skill games with medals. Cameras: Tele Broadcast, Broadcast, Co-op, End to End, Pro.

## Run it

```bash
npm install
npm run dev
```

`npm test` checks movement, ball, assist limits, kick contact, training modes and animation quality without graphics. `npm run build` makes the production build.

## How it works

| Folder | What it does |
|---|---|
| `src/sim` | Movement, ball, kicks and AI at 120 Hz. Humans and AI use the same controller input. |
| `src/anim` | Motion matching over 276 movement clips, 81 kicks, headers and saves timed to the ball, all mirrored; smooth transitions, foot locking |
| `src/render` | Players, ball, kits, pitch, stadium, lighting, cameras |
| `src/game`, `src/ui`, `src/input` | Modes, drills, menus, HUD, controller and keyboard |
| `tools` | Python pipeline that builds the player and animation data |

To rebuild the assets: `pip install numpy scipy pillow`, `tools/fetch.sh`, then `npm run assets`.

## Credits

- **Motion capture:** The data used in this project was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu). The database was created with funding from NSF EIA-0196217. BVH conversion by Bruce Hahne.
- **Player body:** [MakeHuman](https://github.com/makehumancommunity/makehuman) base mesh and targets, CC0.
- **Sky:** Kloofendal 48d Partly Cloudy (Pure Sky), [Poly Haven](https://polyhaven.com), CC0.
- **Libraries:** three.js (MIT), postprocessing (Zlib), n8ao (CC0). Fonts: Barlow and Barlow Condensed (OFL).

All clubs, crests, sponsors and players are invented.
