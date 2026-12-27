# Football Simulator

A 3D football game for the browser, built for a controller.

**Play it: https://coder-4847.github.io/Football-Simulator/**

Full 11 v 11 matches for one or two players, a sixteen-club tournament, and training, in three stadiums by day, dusk, night or rain. There are 20 invented clubs, 24 skill moves, goal replays and a path-traced photo mode. [PLAN.md](PLAN.md) records how it was built and what was measured.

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
| Restart (training only) | R | D-pad up | D-pad up |
| Change tab in menus | Q and E | LB and RB | L1 and R1 |
| Pause | Esc | Menu | Options |

Hold a kick button to fill the bar and let go to strike. Aim with the stick: assist only nudges you. On the default, Semi, it turns a pass by at most 16°, a through ball by at most 24° and a shot by at most 5°; Assisted helps more and Manual not at all (Settings).

While you hold pass or through, a small marker shows who the ball is for, or an arrow at the edge of the screen if they are out of the picture. Holding through also sends the runner and rings the spot they will run onto. Aim at the runner or at the space: both work, and a longer hold plays it further ahead. After the kick keep sprinting; the receiver runs onto the ball. Push clearly away from it to leave it. Kick, sprint, shield and movement buttons can all be changed under Settings, then Buttons; every hint on screen follows.

Skill moves are read from the way your player faces: up is forward, right is to their right. Better players know more of them (one to five stars). The full list is under Controls, then All skill moves; Skill school teaches them one at a time, and `,` and `.` (or D-pad left and right) change the move. After a goal, press a kick button to pick a celebration.

**Two players:** under Kick off, then Players, each person presses left or right on their own controller or the keyboard. Take different sides, or both take the left side to play on the same team. In a tournament, two people can play on the same team.

**Tournament:** sixteen clubs, either in groups and then a knockout, or straight knockout. The other matches are decided by the clubs' ratings, and progress is saved between visits. Level knockout ties go to extra time and penalties; a friendly can use the same rule under Match settings.

**Matches:** choose either club, one of five formations, your line-up, five difficulty levels and the length of a half. Offside, advantage, cards, corners, free kicks, penalties and five substitutions all apply. Change shape, mentality, positions or players under Pause, then Team management. Free kicks near goal and penalties are taken from behind the ball: lean the stick towards a post, hold shoot for power. When you face a penalty, hold the stick the way the keeper should dive. When your keeper has the ball, pass throws it and lob kicks it long. Player switching can be automatic, only for balls in the air, or manual (Settings); the faint arrow shows who you would get.

Difficulty changes how fast and how well opponents think. It never makes them run faster or kick harder.

**Modes:** 11 v 11, 1 v 1 and 3 v 3 on a small pitch, skill school, attack v defence (choose team-mates, defenders and keeper), free training, and seven skill games with medals. Cameras: Tele Broadcast, Broadcast, Co-op, End to End, Pro.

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

`npm test` checks kits, stadium data, replays, movement, ball, assist limits, passes and shots in play, kick, tackle and skill contact, how well bodies match the ball, stick gestures, the laws of the game, whole matches, the tournament, shoot-outs, two-player control, button changes and animation quality without graphics. `npm run build` makes the production build.

## How it works

| Folder | What it does |
|---|---|
| `src/sim` | Movement, ball, kicks and AI at 120 Hz. Humans and AI use the same controller input. |
| `src/anim` | Motion matching over 324 movement clips, plus 502 kicks, first touches, skills, tackles, falls, saves, throws and celebrations timed to the ball, all mirrored; smooth transitions, foot locking |
| `src/render` | Players, ball, kits, pitch, stadiums, crowd, weather, lighting, cameras, and the path tracer behind photo mode |
| `src/game`, `src/ui`, `src/input` | Clubs, modes, drills, replays, cut-scenes, menus, HUD, controller and keyboard |
| `tools` | Builds the player and animation data, and path traces the light in each stadium (`npm run bake`, needed only after changing `src/render/arena.ts`) |

To rebuild the assets: `pip install numpy scipy pillow`, `tools/fetch.sh`, then `npm run assets`. `python3 tools/build_sound.py` (needs ffmpeg) rebuilds the crowd.

## Credits

- **Motion capture:** The data used in this project was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu). The database was created with funding from NSF EIA-0196217. BVH conversion by Bruce Hahne.
- **Player body:** [MakeHuman](https://github.com/makehumancommunity/makehuman) base mesh and targets, CC0.
- **Skies:** Kloofendal 48d Partly Cloudy, Belfast Sunset, Overcast Soil and Qwantani Night (all Pure Sky versions), [Poly Haven](https://polyhaven.com), CC0.
- **Crowd:** made from [Free Crowd Cheering Sounds](https://opengameart.org/content/free-crowd-cheering-sounds) by Gregor Quendel ([gregorquendel.com](https://www.gregorquendel.com)), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); layered, re-pitched, looped and given stadium reverb here. Applause from [OpenGameArt](https://opengameart.org/content/applause-in-a-large-hall-or-church), CC0. Every other sound is synthesised.
- **Libraries:** three.js and three-mesh-bvh (MIT), postprocessing (Zlib), n8ao (CC0). Fonts: Barlow and Barlow Condensed (OFL).

All clubs, crests, sponsors and players are invented.
