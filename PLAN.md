# 3D football game: six-stage plan

**Goal:** a playable 3D football game in the browser that feels like EA FC: broadcast camera, controller first, weighty players, semi-assisted passing and shooting, skill moves, and animation that flows. It ships at https://coder-4847.github.io/Football-Simulator/.

Each stage ends in something you can play, and has checks it must pass before the next one starts.

---

## Why the last version felt wrong

| What you felt | What the old code did | What replaces it |
|---|---|---|
| Passes auto-locked | It considered any teammate within about ±99° of the stick, then replaced your aim with that player's position | A narrow cone, and a hard cap on how far assist can bend your aim |
| Passes still went astray | After locking on, it added random error to direction and distance | Error comes from things you can see: body angle, pressure, weak foot, first-time hits |
| Stiff, robotic players | All movement was computed from a 42-number pose formula, with no recorded human motion | Real motion capture, chosen and blended continuously |
| Kicks felt disconnected | The ball left on a fixed 25–40 ms timer | The ball leaves on the frame the boot touches it |
| Ball looked glued on | A spring held the ball to the dribbler | Each touch is a real kick, and the ball is loose between touches |
| Strange AI | AI and human players used different logic | AI plays through the same virtual controller, with the same limits as you |

## Main decisions

| Area | Decision |
|---|---|
| Codebase | Start clean. Remove manager mode and the 2D renderer. Keep the deploy workflow and test setup, and reuse the old rules and gamepad code where it holds up. Everything stays in git history. |
| Engine | TypeScript, Vite and Three.js on WebGL2. It runs in more browsers than WebGPU and its lighting add-ons are mature. |
| Simulation | Fixed 120 Hz, separate from rendering, so matches can be tested without graphics. |
| Camera | FC's default view: high on the touchline, zoomed in, following play. Tele, Co-op and End-to-End views are options. |
| Player bodies | MakeHuman base mesh and body shapes (CC0), fitted with our own kits, boots and hair. |
| Movement | CMU motion capture (free to use, including commercially), plus about 15 useful clips from the CC0 Quaternius packs. |
| Clubs | 20 invented clubs that echo real ones through city, colours and kit style. Crests are original, never near-copies. Player names are invented. |

### Lighting

Full path tracing of a live match is too slow for a browser. We use it where it costs nothing during play:

- **Stadium:** bounced light is path traced ahead of time and stored in textures.
- **Live match:** real-time floodlight and sun shadows, contact shading, reflections and filmic colour.
- **Photo mode:** pause or stop a replay and the frame is properly path traced over a few seconds.

### Animation

FC has thousands of captured moves. We aim for **250+ clips, counting mirrored left and right versions**, and make them go further:

- **Motion matching** picks the best next moment of movement many times a second, instead of switching between a few loops.
- **Smooth transitions and foot locking** remove popping and sliding.
- **Contact warping** bends a kick, header or tackle so the foot or head really meets the ball.

| Group | Target clips | Source |
|---|---|---|
| Walk, jog, run, sprint, start, stop, turn, sidestep, backpedal | 110 | Motion capture |
| Passes, shots, volleys, crosses | 45 | Captured football kicks, plus edited variants |
| First touch, chest, thigh, dribble touches | 25 | Capture edits and hand-made |
| Skill moves | 24 | Hand-made over captured movement |
| Tackles, blocks, shoulder contact, stumbles, falls, get-ups | 25 | Mixed |
| Headers and jumps | 12 | Mixed |
| Goalkeeper | 25 | Mostly hand-made |
| Celebrations, reactions, throw-ins | 20 | Mixed |

**Biggest risk:** free football capture is thin. The CMU library has real football kicks, but I found no captured skill moves, slide tackles or keeper dives. Those are hand-made and will look less natural than the running. The Quaternius packs add one sprint loop, a slide, jumps, hits and a get-up, but sprint starts, turns and stops still have to be built from slower runs.

---

## Stage 1: One player who feels right (done)

*Proves the riskiest part first.*

- Clear the repo and set up the new project and asset pipeline.
- Convert motion capture onto a realistic player body.
- Motion matching, smooth transitions and foot locking.
- Regulation pitch with real grass, goals, daylight and shadows.
- FC-style camera, with full controller and keyboard input.

**You can play:** run, sprint, turn and stop with one player on a full pitch.

**Measured:** planted feet move at most 2.4 mm in the random-input test; in that test 2–4% of near-ground foot frames still show a short slide; 95% of top speed in 2.4–4 s; 276 clips built. Frame rate on a real graphics card is not measured yet.

**Must pass:** planted feet slide less than 3 cm; input reaches movement within 100 ms; 0 to top speed takes a realistic 3–4 s; no visible pops in recorded turn tests.

## Stage 2: Ball, passing and shooting (done)

- Ball physics: roll, bounce, spin, swerve, post and net.
- Touch-by-touch dribbling: close control, sprint knock-ons, shielding.
- Ground, through, lobbed and driven passes, plus crosses.
- Normal, finesse, low-driven, power and chip shots, plus volleys and headers.
- First touch that depends on ball speed and which way you face.

**Assist rules (Semi, the default):**

| | Passing | Shooting |
|---|---|---|
| Who or what it considers | Teammates within ±30° of your aim | The goal frame |
| Most it can bend your aim | 10° | 5° |
| Power | Your bar decides; assist closes 40% of the gap to ideal | Your bar decides; overhitting goes over |
| Nobody there | The ball goes exactly where you aimed | You can miss |

The receiver moves to meet the pass. The ball never curves to find them. Assisted and Manual are also in settings.

**You can play:** a training pitch with teammates, a defender and a basic keeper.

**Measured:** assist stayed within its cap in all 10,000 test passes, and passes with nobody in range went exactly where aimed. In 110 test kicks the ball left within one frame of boot contact, with the boot at most 1.8 cm short of it. Dribble touches connect in at least 90% of cases; the worst missed by 8 cm. Against the keeper from about 17 m, 0 of 60 central shots scored, 100 of 120 good corner shots did, and 59 of 60 full-power shots missed. 81 kick, header and save clips were added. Frame rate on a real graphics card and a physical controller are still untested.

**Must pass:** assist never exceeds its cap across 10,000 test passes; a pass aimed at empty space goes there; the ball leaves within one frame of boot contact.

## Stage 3: Skill moves and the full animation set (done)

- 24 skill moves on the right stick, in five star levels: stepovers, body feints, ball roll, drag back, roulette, elastico, heel flick, rainbow, fake shot and more.
- Skills move the ball for real, so a mistimed one can be tackled.
- Standing and slide tackles, jockeying, shoulder battles, falls and recoveries.
- Goalkeeper dives, catches, parries, throws and kicks.
- Headers, throw-ins, celebrations and reactions.

**You can play:** 1v1 and 3v3 against simple opponents, plus a skill practice area.

**Must pass:** 250+ clips in use; every skill works from both feet and can be escaped or punished; boot-to-ball gap under 5 cm at contact.

**Measured:** 501 clips in the file, 375 of them seen in six short games. All 24 moves completed off both feet, standing, jogging and sprinting; in 1,128 skill touches and 120 tackles the boot was never more than 5 cm from the ball. Ordinary dribble touches had a median gap of 0 and a worst case of 8.3 cm. Against a defender who goes for the ball, a well-timed move kept it 85% of the time and a late one 7%. Slides from behind were fouls. A computer playing both sides of a three-minute 3 v 3 averages about four goals.

**Built by hand, not captured:** the skill moves, tackles and slides are planned footsteps and poses, because the free capture library has none. **Not checked yet:** a physical controller, and frame rate on a real graphics card.

## Stage 4: Real 11v11 football (done)

- Team shape by formation: lines, width, pressing triggers and cover.
- Off-ball runs: overlaps, third-man runs, checking to the ball, holding the offside line.
- On-ball choices based on space and risk, with human reaction delays.
- Keeper positioning, rushing out and distribution.
- Offside, fouls, advantage, cards, corners, free kicks, penalties, substitutions.
- Player switching: automatic, manual and right-stick.
- Five difficulty levels that change decisions and reactions, never physics.

**You can play:** a full match against the AI.

**Must pass, averaged over 200 AI matches scaled to 90 minutes:** 75–88% pass completion, 8–18 shots per team, 2–3.5 goals per match, and no stuck play.

**Measured** over 200 computer matches at Professional, two six-minute halves counted as 90 minutes on the match clock: 77.7% of passes completed, 8.8 shots per team, 3.09 goals per match, 2 fouls per team, and the ball never still for more than 5.5 seconds in play. Clearances are not counted as passes. Professional against the other four levels, seven matches each: Amateur 4.1–0.1, Semi-pro 2.4–1.4, World class 0.9–1.9, Legendary 0.4–3.6.

## Stage 5: Make it look real (done)

- Three stadiums with crowds, ad boards, dugouts and tunnels.
- Day, dusk, night and rain, with the lighting described above.
- 20 clubs with home and away kits, crests, names and numbers.
- Varied faces, skin tones, hair, builds and boots. Kit cloth movement and sweat.
- Mown pitch patterns, wear, wet grass and moving nets.
- Goal replays, broadcast cut-scenes and path-traced photo mode.

**You can play:** the same match, now looking like a broadcast.

**Must pass:** side-by-side screenshot review from the match camera; quality presets from Low to Ultra; first download under 40 MB.

**Measured:** the first download is 17.4 MB; the other stadiums' light and skies load when chosen. Screenshots were reviewed for all three stadiums by day, dusk, night and rain, at Low, Medium, High and Ultra, and beside Stage 4. In all 380 pairings the visitors' kit, the keepers' kits and the referee's kit stay distinct. The game itself takes about 1 ms of processor time per frame, before drawing.

**Good to know:** rain is visual only. The three stadiums are light baked for day and dusk; the crowd are flat pictures that turn to face the camera, so they look simple in close-ups. The referee and assistants follow play but do not get in the way of it. **Not checked yet:** a physical controller, and frame rate and photo time on a real graphics card. Crowd sound comes in Stage 6.

## Stage 6: Finish, polish and ship (done)

- Menus fully usable on a controller: Kick Off, Tournament, Training, Settings.
- Team select, line-ups, formations, tactics, scoreboard, radar and match stats.
- Layered crowd, kicks, whistle and net sound, plus controller rumble.
- Local two-player, button remapping and assist settings.
- Tuning from your playtest notes, performance work and bug fixing.
- **Final step:** commit and push everything, deploy, load the live site to confirm the new build is running, then send you the github.io link.

**Must pass:** all tests green; full match on the live site with no errors.

**Measured:** 105 automated tests pass. Kick Off, Tournament, Settings and button changes were driven from start to finish with simulated controllers only, including two at once. Crowd level roughly doubles near goal and doubles again for a goal, without clipping. The resolution drops to as little as 55% when frames run late and climbs back when they do not.

**Good to know:** two players share one broadcast camera, so an arrow at the edge of the screen shows a player who is out of the picture. In a tournament the second player can only join your team. A cup match you leave early is not counted and can be played again. **Not checked:** a physical controller, how the sound comes across by ear, and frame rate on a real graphics card.

---

## What to expect

- **Match camera:** convincing, fluid football is a realistic target.
- **Close-ups:** faces and hair will fall clearly short of FC, which scans real players.
- **Left out:** online play, commentary, career mode, and real clubs or players.

## What I need from you

1. **A few minutes of play after each stage, on your controller.** I can test numbers and screenshots here, but not how it feels in the hands.
2. **Your frame rate and graphics card after Stages 1 and 5.** This machine has no graphics card, so I can't measure real speed. The target is 60 fps at 1080p on a mid-range gaming laptop.

## Asset licences

| Asset | Terms | Status |
|---|---|---|
| [CMU motion capture](https://mocap.cs.cmu.edu/) ([BVH copy](https://github.com/una-dinosauria/cmu-mocap)) | No restrictions on use | Downloaded and checked: boot speed in the kicks peaks around 10–12 m/s |
| [MakeHuman](https://github.com/makehumancommunity/makehuman) assets | CC0 | Base mesh downloaded and checked |
| [Quaternius animations](https://quaternius.com/packs/universalanimationlibrary.html) | CC0 | Both free packs downloaded and checked: 89 clips, about 15 useful for football |
| [Poly Haven](https://polyhaven.com) (four skies) | CC0 | In the game |
