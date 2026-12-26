# Football Simulator

A 3D football game for the browser, built for a controller. It is being rebuilt from scratch in six stages; see [PLAN.md](PLAN.md).

**Stages 1 to 5 are done:** full 11 v 11 matches against the computer in three stadiums, by day, dusk, night or rain, with 20 clubs, crowds, goal replays, cut-scenes and a path-traced photo mode.

## Play

| Action | Keyboard | Xbox | PlayStation |
|---|---|---|---|
| Move | W A S D | LS | L stick |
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
| Skill moves | Arrow keys | RS | R stick |
| Fake shot | K then J | B then A | ○ then ✕ |
| Knock the ball on | F | RB + RS | R1 + R stick |
| **Defending:** standing tackle | K | B | ○ |
| Slide tackle | L | X | □ |
| Contain | hold J | hold A | hold ✕ |
| Second man press | hold E | hold RB | hold R1 |
| Switch player | Q | LB | L1 |
| Switch towards a player | Arrow keys | RS | R stick |
| Mentality in a match | , and . | D-pad left and right | D-pad left and right |
| Change camera | V | View | Create |
| Restart | R | D-pad up | D-pad up |
| Pause | Esc | Menu | Options |

Hold a kick button to fill the bar and let go to strike. Aim with the stick: assist only nudges you (at most 10° on passes and 5° on shots). Assisted and Manual are in settings.

Skill moves are read from the way your player faces: up is forward, right is to their right. Better players know more of them (one to five stars). The full list is under Controls, then All skill moves; Skill school teaches them one at a time, and `,` and `.` (or D-pad left and right) change the move. After a goal, press a kick button to pick a celebration.

**Matches:** choose either club, one of five formations, five difficulty levels and the length of a half. Offside, advantage, cards, corners, free kicks, penalties and five substitutions all apply. Change shape, mentality or players under Pause, then Team management. Free kicks near goal and penalties are taken from behind the ball: lean the stick towards a post, hold shoot for power. When you face a penalty, hold the stick the way the keeper should dive. When your keeper has the ball, pass throws it and lob kicks it long. Player switching can be automatic, only for balls in the air, or manual (Settings); the faint arrow shows who you would get.

Difficulty changes how fast and how well opponents think. It never makes them run faster or kick harder.

**Modes:** 11 v 11, 1 v 1 and 3 v 3 on a small pitch, skill school, attack v defence (choose team-mates, defenders and keeper), free training, and six skill games with medals. Cameras: Tele Broadcast, Broadcast, Co-op, End to End, Pro.

**Stadiums and light:** choose the ground, time of day, weather and your strip before a match. Rain changes the look only, not how the ball rolls.

**Replays:** goals replay by themselves; press pass to skip any replay or cut-scene. Pause, then Instant replay, shows the last few seconds from six cameras at any speed. Both can be turned off in Settings.

**Photo mode:** open it from the pause menu, or with I / Y / △ in the replay viewer.

| Photo mode | Keyboard and mouse | Xbox | PlayStation |
|---|---|---|---|
| Move | W A S D | LS | L stick |
| Look | Arrow keys, or drag | RS | R stick |
| Down / up | C / Shift | LT / RT | L2 / R2 |
| Zoom out / in | Q / E, or wheel | LB / RB | L1 / R1 |
| Background blur | , and . | D-pad left and right | D-pad left and right |
| Take the photo, then save it | J | A | ✕ |
| Back | Esc | Menu | Options |

The picture starts grainy and clears as light is traced. You can save it at any point.

## Run it

```bash
npm install
npm run dev
```

`npm test` checks kits, stadium data, replays, movement, ball, assist limits, kick, tackle and skill contact, stick gestures, the laws of the game, whole matches and animation quality without graphics. `npm run build` makes the production build.

## How it works

| Folder | What it does |
|---|---|
| `src/sim` | Movement, ball, kicks and AI at 120 Hz. Humans and AI use the same controller input. |
| `src/anim` | Motion matching over 276 movement clips, plus 225 kicks, skills, tackles, falls, saves, throws and celebrations timed to the ball, all mirrored; smooth transitions, foot locking |
| `src/render` | Players, ball, kits, pitch, stadiums, crowd, weather, lighting, cameras, and the path tracer behind photo mode |
| `src/game`, `src/ui`, `src/input` | Clubs, modes, drills, replays, cut-scenes, menus, HUD, controller and keyboard |
| `tools` | Builds the player and animation data, and path traces the light in each stadium (`npm run bake`, needed only after changing `src/render/arena.ts`) |

To rebuild the assets: `pip install numpy scipy pillow`, `tools/fetch.sh`, then `npm run assets`.

## Credits

- **Motion capture:** The data used in this project was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu). The database was created with funding from NSF EIA-0196217. BVH conversion by Bruce Hahne.
- **Player body:** [MakeHuman](https://github.com/makehumancommunity/makehuman) base mesh and targets, CC0.
- **Skies:** Kloofendal 48d Partly Cloudy, Belfast Sunset, Overcast Soil and Qwantani Night (all Pure Sky versions), [Poly Haven](https://polyhaven.com), CC0.
- **Libraries:** three.js and three-mesh-bvh (MIT), postprocessing (Zlib), n8ao (CC0). Fonts: Barlow and Barlow Condensed (OFL).

All clubs, crests, sponsors and players are invented.
