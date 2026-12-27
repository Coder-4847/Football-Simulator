# 3D football game: eight-stage plan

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

## Stage 7: Passing, through balls and shooting (done)

**What I measured before this stage** (scripted player, default Semi assist):

| Test | Result | Cause |
|---|---|---|
| Through ball to an unmarked runner, run and sprint held after the pass | Reached 0–4% of the time | A pushed stick overrides the run to the ball, so the runner sprints away from it |
| The same ball, stick released | Reached 100% | The aim is usable. The hand-over to the receiver is what breaks it |
| Normal pass to an unmarked runner, sprint held / released | 2–25% / 73–100% | Same cause |
| Through ball over 20 m | Leaves at 8 m/s, takes 3.4 s | It is weighted to die at the runner's feet, so defenders get there first |
| Lobbed through ball | The runner is usually standing still when it arrives | It drops short of the run |
| Aim assist | Hits its 10° limit on about half of passes to a runner | The limit is measured from where you point, not from where the run is going |
| Shots from 11 to 27 m at an empty goal | All in for a hold of up to 0.5 s | Unhurried shots are nearly identical and carry almost no risk |
| Shots against a keeper | 11 m: always a goal from a 0.35 s hold. 27 m: always saved up to 0.35 s | Pace and keeper reach are out of balance with distance |
| Button release to ball leaving | About 0.25 s | Fixed wind-up, even for a short pass |

**Receiving**
- The receiver runs onto the pass while you hold sprint. Your stick shapes the run and chooses the first touch. A clear push away from the ball still breaks off.
- Receivers come to meet a slow ball, take a fast one in stride, and shape their body before it arrives.

**Through balls, rebuilt**
- Choose the run first, then the spot: search along each run for a point the runner reaches before any defender or the keeper, while staying onside.
- Pointing at the runner or at the space both work. Assist steers towards that spot, still with a firm limit, and power sets how far ahead it goes.
- Pressing through sends the runner at once. The ball travels faster, is met at running speed, and can bend around a defender. The lobbed version drops over the line and into stride.
- If no run is on, it becomes a sensible pass into space, never a ball to nobody.

**Passing**
- Power covers the distances you actually use, with finer control for short passes. Short passes leave faster.
- Choosing the target weighs who is open and moving, not only who is closest to the stick. A marker shows who the pass is meant for while you hold the button.
- Three clear assist levels stay. Semi still never locks on.

**Shooting**
- Stick picks the corner, power picks height and pace, with a wider useful range. Distance, balance, pressure and weak foot matter visibly.
- Separate feel for placed, driven, finesse, chip, volley and first-time shots, including dip and swerve.
- Keepers retuned by distance, so close shots can be saved and good long ones can go in.

**Computer teams** get the same passes. They will also shoot more: they managed one shot in two short test matches.

**You can play:** everything above in matches, plus a through-ball drill in Training.

**Must pass** (Semi assist, sprint held):
- Unmarked runner reached by at least 90% of normal and through passes, and still moving at 6 m/s or more for through balls.
- With an open lane in a match, at least 80% of normal passes and 60% of through balls completed.
- A 20 m through ball arrives in under 2.2 s. A short pass leaves within 0.15 s of release.
- Unpressured shots from 16 m go in 25–45% of the time against a good keeper, falling steadily with distance and pressure.
- Assist never turns the ball past its stated limit, tested over 10,000 passes.

**Measured** (scripted player, Semi, sprint held):

| Test | Before | Now |
|---|---|---|
| Unmarked runner reached, normal pass / through ball | 2–25% / 0–4% | 100% / 100% |
| Runner's speed when a through ball arrives | mostly not reached | 7.3–7.7 m/s; lobbed 6.8–7.1 m/s |
| Open lane in a match, normal passes completed | 61% | 85% of 476 passes |
| Open lane in a match, through balls completed | 0 of 11 | 79% of 102 balls |
| 20 m through ball arrives | 3.4 s | 1.6 s |
| Short pass, release to ball leaving | about 0.25 s | 0.12 s standing or jogging, 0.16–0.2 s at a sprint |
| Shots with no pressure from 8 / 12 / 16 / 21 / 27 m, good keeper | 96 / 86 / 34 / 33 / 23% | 74 / 61 / 38 / 31 / 16% |
| The same shots with a defender close | not measured | 54 / 29 / 26 / 10 / 3% |
| Computer v computer, shots in 16 three-minute halves | 69 | 109 |

Assist stayed inside its limit in 10,000 ground passes and 10,000 through balls. 113 automated tests pass.

**Good to know:** to reach a runner, Semi now turns a normal pass by up to 16° (it was 10°) and a through ball by up to 24°. The shot limit is still 5°. Curling a ball round a defender is rare: the pass finder only does it when no straight ball is safe. **Not checked:** a physical controller, and how the new weight of pass feels to a person.

## Stage 8: Animation that matches the play (done)

**What I measured before starting:**

| Test | Result | Cause |
|---|---|---|
| Ball direction against body direction in a kick | Typically 36° apart, up to about 60° | Kicks are chosen by running speed and pose. The direction of the pass is never considered |
| Ball direction against the swing of the boot | Typically about 50° apart | Same, so the leg swings one way and the ball leaves another |
| Leg bent away from its recording to reach the ball | Kicks 19 cm, dribble touches 41 cm, worst tenth over 80 cm | Too few clips for where the ball really is |
| Variety | 12 pass clips are 4 recordings at 3 speeds. Shots are also 4 recordings | Everyone strikes the ball alike |
| Fast running | 8 seconds of sprint footage. Clips switch 4 times a second | Fast play is stitched from slower runs, which reads as jitter |

**Kicking**
- Build a full family of kicks for each foot: ahead, across the body, outside, to the side and behind, for soft, firm and full power.
- Choose by direction, foot, ball position and height, then turn hips and shoulders towards the target.
- Fit the last two steps so the standing foot lands beside the ball. Follow-through matches the power, then flows into the next stride.

**Ball at the feet**
- Line up strides and touches, so the foot goes to the ball as part of a step rather than reaching for it.
- More first touches: cushion, across the body, on the turn, and off the outside of the boot.

**Movement**
- New sprint, start, stop, cut and turn clips, fewer switches, and lean that follows the turn.
- Limit turning and braking to what the clips can show, without losing response.
- Heads and shoulders follow the ball, and players brace, reach and recover on contact.

**Review by eye as well as by number:** frame-by-frame strips of every kick, touch and turn, from the match camera and up close, before and after.

**Must pass:**
- Boot swing within 20° of the ball's direction and body within 35° for 90% of kicks, except deliberate backheels and flicks.
- Typical leg bend under 8 cm for kicks and 15 cm for touches.
- At most 2.5 clip switches a second, with no new foot sliding, and the boot still within 5 cm of the ball in kicks.
- Stick response stays under 100 ms, and Stage 7's passing numbers still hold.

**Limit to expect:** there is still very little free football motion capture, so many of the new kicks will be edited or hand-built from the recordings we have. They should match the play, but they will not reach FC's captured quality.

**Final step:** publish, check a full match on the live site, and send you the link.

**Measured when done** (8 computer matches, every player animated, 163 kicks and 403 touches; `tests/bodies.test.ts` now fails if any of these slips):

| Test | Before | Now | Limit |
|---|---|---|---|
| Boot swing against the ball's direction, 90% of kicks | 93° | 15° | 20° |
| Body against the ball's direction, 90% of kicks | 62° | 33° | 35° |
| Typical leg bend, kicks | 27 cm | 6 cm | 8 cm |
| Typical leg bend, touches | 44 cm | 13 cm | 15 cm |
| Clip switches a second | 4.2 | 2.4 | 2.5 |
| Feet sliding on the grass | 1.8% | 1.5% | no worse |
| Boot to ball in kicks | touching | touching | 5 cm |

**How it works now**
- Kicks: every pass, shot, finesse, lob, chip and volley comes in three to five directions and several speeds, and passes also in soft and firm. The game picks by direction, power, foot, speed and pose. The run-up is shifted so the boot arrives at the ball, and the swing is turned to the line the ball will take.
- Touches: the animation tells the game where each boot will be over the next third of a second, and the touch waits for the stride that reaches the ball. At walking pace a first touch is its own action: cushion, across the body, on the turn, or outside of the boot.
- Movement: new starts, stops, cuts and turns are generated from the game's own movement rules, so they show exactly the turns and braking the game asks for. That is why turning and braking did not have to be slowed down.
- Heads and shoulders follow the ball, bodies bank into turns and rock back to brake, and players lean into a shoulder challenge.

**Good to know**
- The kicks and turns are edited from a small number of recordings, so they match the play but are not at FC's captured quality.
- There is no separate clip for a kick straight to the side. The body turns first, so the ball leaves within about 45° of where it faces. Behind is still the backheel.
- One touch in ten still bends the leg 40 cm or more, mostly when the ball is well out to the side or behind.
- While running fast, clips still switch 2.9 times a second.
- Stage 7's passing and shooting numbers still hold, and 114 automated tests pass. **Not checked:** a physical controller, how the new movement feels to a person, and frame rate on a real graphics card.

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
