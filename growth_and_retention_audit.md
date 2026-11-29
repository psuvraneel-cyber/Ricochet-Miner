# Ricochet Miner — CrazyGames Basic Launch Growth, Retention, Conversion & Crash Audit

**Audit date:** 2026-11-29 (Day 2 of Basic Launch) · **Build audited:** `52ae58e` (branch `claude/ricochet-miner-audit-550ca9`) · **Mode:** read-only (no source, test, script or asset was modified)

## How this was measured

| Method | What it produced |
|---|---|
| Full read of `src/main.ts`, `core/*`, `sdk/*`, `systems/*`, `world/ShaftGenerator.ts`, `config/gameConfig.ts`, `physics/AntiSoftlock.ts`, the relevant parts of `PhysicsEngine.ts`, `AudioEngine.ts`, `MusicEngine.ts`, `Renderer.ts`, `SpriteAtlas.ts`, and the UI modals | Every `file:line` citation below |
| Fresh `vite build` of the CrazyGames target (identical to the shipped `dist/crazygames` except 4 post-build HUD/style/adapter diffs) | The bundle tested in Playwright |
| **Playwright** (Chromium headless) against that bundle with a mocked CrazyGames SDK v3 that timestamps every SDK call. Mobile `390×844 @ DPR 3` (touch, mobile UA) and Desktop `907×510 @ DPR 1`. Hooks counted decoded audio bytes, decoded image bytes, canvas size, listeners, errors and frames | Boot timings, gesture results, run lengths, memory numbers, stress test |
| **Headless sim** (`vite-node`) driving the real `PhysicsEngine`, `ShaftGenerator`, `EconomySystem` and `ProgressionSystem` with the same per-tick logic as `main.ts` | Shot-1 outcomes, run lengths, dead time, unlock timeline (12 seeds) |
| `npx vitest run` | Baseline: **56/56 tests pass** |

**Limits, stated plainly.**
- Headless Chromium uses software rasterisation. The fps numbers compare DPR settings with each other; they are not absolute phone fps.
- iOS Safari memory kills (jetsam) and Android pull-to-refresh cannot be reproduced headless. Those findings come from measured allocations plus CSS and listener inspection.
- The live KPIs come from **53 visits**. A 7.14 % mobile crash rate is about **2 events in roughly 28 sessions**, so treat every percentage as directional.
- The "average human" in the sim is a model: random aim within ±35°, discovers Mag-Pulse at run 4 and uses it on 40 % of runs, spends 9 s between runs, buys the cheapest upgrade first, and gets CrazyGames midgame ads.

---

## 1. Brutal Executive Diagnosis

### #1 — On mobile, the two natural gestures do nothing, and the tutorial teaches the gesture that is cancelled (cause of the 1-minute quits and the 29 % mobile conversion)
- Mobile defaults to `'slingshot'` (`main.ts:1907-1911`). In slingshot mode, a drag **downward** of more than 22 px **cancels** (`InputManager.ts:208`, `dyCss > 22`). A tap shorter than 18 px also cancels (same line, `distCss < cancelDeadzone`).
- The FTUE hand animates **downward 28 px** (`styles.ts:537-540`, `rmPull { translateY(28px) }`, applied at `styles.ts:504-507`). The first frame also shows a **down arrow** and down chevrons under the turret (screenshot `mobile_01_first_frame.png`).
- **Playwright, 390×844, the real build:**

  | Gesture a new phone player tries | Shot fired? |
  |---|---|
  | Tap on the TNT target | **NO** |
  | Tap near the turret | **NO** |
  | Drag down toward the target | **NO** |
  | Drag down 28 px (the exact FTUE gesture) | **NO** |
  | Drag **up** (pull-back) | YES |

- The repo's own playtest harness hides this. It uses `Math.abs(dyCss)` (`tests/autonomous-playtest.ts:92`), so up and down drags both "work" in tests and fail in the real game.
- Mobile is 41 of 53 visits. A player who taps or drags toward the blocks three times, sees nothing happen, and leaves matches "11/27 quit inside 60 s".

### #2 — The first two minutes are a modal treadmill: 2–7 s of action, then a full-screen "Run Complete"
- Run length is driven by bounces: 8 base bounces (`gameConfig.ts:831-833`), 1 bounce per non-cleaving block hit and 0.5 per wall (`gameConfig.ts:138-139`). Early on the damage of 10 cannot cleave 13+ HP blocks, so every hit costs a bounce.
- **Measured run lengths:**
  - Desktop runs 1–6: **6.7 s, 3.0 s, 2.4 s, 2.3 s, 2.7 s, 5.2 s**.
  - Mobile run 1: **2.4 s**.
  - Sim, 20 sloppy Run-1 shots: **average 2.7 s**.
- After every run comes `RunSummaryModal` (`main.ts:1391-1467`, `RunSummaryModal.ts:82-119`), with only two options: **Launch Again** or **Upgrades → Shop → Buy → Close → Fire**.
  - Measured: 4 clicks to upgrade and relaunch, versus 2 clicks to relaunch without upgrading.
  - That is a modal bounce every ~3 s of play for the first 6 runs.
- This is the desktop `1m 47s` story. Desktop aiming itself works (a click below the turret fired 6/6 times). What fails is the rhythm.

### #3 — Run 1 payoff is a coin flip
The guaranteed FTUE cluster (`ShaftGenerator.ts:91-95, 168-188`) puts the TNT at row 5 col 4, directly below the turret. Sloppy aim mostly misses it.

**Sim, 20 shots from −35° to +35° off vertical, no skills used:**
- Only **6/20 shots hit the FTUE TNT**.
- **8/20 earn ≥ 25 coins** (the price of the first upgrade, `gameConfig.ts:392`).
- **9/20 earn ≤ 4 coins**. Average 23.8 coins, range 0–71.

Even with perfect Mag-Pulse and Overclock use, only 11/20 shots reach 25 coins.

### #4 — Around minute 3–6 the game turns into a 1–3 minute "bumper pinball" with near-zero income, then a midgame ad (the 5–6 minute cliff)
- Once drill damage reaches 1.7× block HP, the blade **cleaves through blocks with no bounce cost** (`PhysicsEngine.ts:540-562`; the `precision_cleave` default skin lowers the ratio from 2.0 to 1.7). The shaft gets hollowed out.
- What remains are **bumpers**:
  - indestructible until hit 5 times (`gameConfig.ts:141`);
  - each hit grants **+2 bounces** (`gameConfig.ts:142`, `PhysicsEngine.ts:425-428`);
  - each hit **resets the stall watchdog** (`PhysicsEngine.ts:430` → `AntiSoftlock.ts:48-57`).
- **Mag-Pulse also resets the watchdog** (`PhysicsEngine.ts:1215`). The 4.5 s drain in `AntiSoftlock.ts:80-93` therefore rarely fires, and the blade pinballs in an empty corridor earning about 1 coin/s.
- Traced run (sim seed 0, run 7): **160.6 s long, 102 s with no block broken**. The coin counter went 1,312 → 1,615 over the last 130 s.
- **12-seed distribution:**
  - The first >60 s run **ends at 3.5–6.2 min (median ≈ 4.7 min)**, carrying **23–110 s of dead time**.
  - **27–58 % (median ≈ 45 %) of all flight time in minutes 0–8 is dead time**.
- The first **midgame ad** fires on the next "Launch Again" after 180 s (`adConfig.ts:10-11`, `main.ts:1470-1484`). In the sim it **lands at 5:22–5:40**, right after the boredom peak.
- On top of this, **every Quarry run is the identical layout**. `ShaftGenerator.reset()` reseeds with the constant `0x5249434f` (`ShaftGenerator.ts:32, 44`) because `main.ts:260-266` and `main.ts:988-994` never pass a seed. Verified in the sim: the first 48 rows are byte-identical across runs.

### #5 — Mobile crash vector: about 125 MB of decoded audio allocated in one burst at the first touch, on a 3× resolution canvas
- On the first gesture `AudioEngine` creates the context and calls `music.attach()` and `preloadSfxSamples()` (`AudioEngine.ts:345-348`).
- `MusicEngine.attach()` then fires `preloadAllTracks()` (`MusicEngine.ts:395-398`). That function **decodes all 4 BGM MP3s concurrently** (`Promise.all`, `MusicEngine.ts:482-505`) and keeps them for the whole session (`trackBuffers`, `MusicEngine.ts:372`; nothing ever deletes from it).
- **Measured in Playwright at 48 kHz:** 26.7 + 30.0 + 27.2 + 37.0 = **120.9 MB of PCM decoded within 85 ms**. Total audio including 45 SFX is **125 MB**.
  - Biome-1 players can only ever hear `bgm_surface` (`MusicEngine.ts:513-515`), so **~94 MB is dead weight** for every day-1 player.
- **Canvas:** DPR is clamped at **3** (`ViewportManager.ts:45`), so the backbuffer is 1170×2532 = **11.3 MB** before compositor copies.
  - Same 90 s stress: **14–18 fps at DPR 3 vs 48–54 fps at DPR 1.5**.
- **Images:** 98 images, **19.4 MB** decoded, all loaded eagerly at boot (`SpriteAtlas.ts:240-255`), including art for all 6 biomes and all skins.
- There is **no global `error` / `unhandledrejection` handler** and `void app.boot()` (`main.ts:1966`) has no `catch`. When something does go wrong in the field, nothing records it.

---

## 2. Minute-by-Minute Player Experience Timeline (Minutes 0–15)

Sources: Playwright (first minute, both devices) and the 12-seed "average human" sim (ranges are min–max, with the median in brackets).

| Time | Desktop 907×510 | Mobile 390×844 | Verdict |
|---|---|---|---|
| **0:00** | Boot: `loadingStart` at 213 ms, `loadingStop` + `gameplayStart` at 338 ms (local). No title screen, straight to aiming (`main.ts:281-288`). Frame 1: shaft, labelled HP blocks, TNT, "AIM & CLICK TO LAUNCH" | Same boot (`loadingStop` at 270 ms). Frame 1: "DRAG TO AIM & RELEASE" with a **down arrow** and down chevrons | Fast, clean first frame with no white flash (`index.html:26` background `#090d16`) ✅ |
| **0:00–0:10** | Hover shows the trajectory; a click below the turret fires. A drag *up from the turret* (slingshot instinct) is cancelled (`InputManager.ts:243`) | **Tap → nothing. Drag toward target → nothing. FTUE gesture → nothing.** Only an upward pull fires | 🔴 **Mobile friction wall.** First-shot success depends on guessing the inverse gesture |
| **0:10** | Run 1 lasted **6.7 s** → "Run Complete" | Run 1 **2.4 s** → "Run Complete" | 🔴 Payoff over before the player understands it |
| **0:15** | Earned 0–71 coins (average 24). 55 % of sloppy first shots cannot afford the 25-coin upgrade | Same | 🟠 Coin-flip dopamine |
| **0:45** | Runs 2–4 done, each 2.3–3 s of play plus a modal, a shop hop and a re-aim. Damage Lv 3–4 | Same | 🔴 Modal treadmill. Mag-Pulse button reads "[SPACE]" even on phones (`HUDController.ts:174`). No "TAP NOW" prompt anywhere |
| **1:30** | Damage Lv 5 at 1:21–1:25. First vault → Relic Draft at 1:19–5:37 (median 1:56). Drone free at 100 m, 1:21–4:20 (median 2:12), **with no announcement** (nothing in `finishRun`, `main.ts:1332-1468`) | Same | 🟢 Best stretch: runs get longer and the first perk arrives |
| **3:00** | The first cleave-through run begins (runs 6–8). The blade hollows out the shaft | Same | 🟡 Exciting for 20–40 s… |
| **5:00** | …then **bumper pinball**: one blade ricochets, "+2 BOUNCE" toasts, about 1 coin/s. This run ends at 3.5–6.2 min (median 4.7) carrying 23–110 s of dead time. **First midgame ad at 5:22–5:40** | Same, plus frame-rate drops at DPR 3 | 🔴 **The 5–6 min cliff**: longest boredom, then an interstitial |
| **8:00** | Biome-1 Boss Gate broken at 6:24–10:34 (median ≈ 8:36). Boss HP persists between runs (`ProgressionSystem.ts:52-57`) but there is no between-run "boss 63 % down" goal display | Same | 🟠 The first big milestone arrives after the median player has already left |
| **12:00** | 2nd blade (Multi-Orb Lv 2, base cost 480, `gameConfig.ts:410`) at 7:53–11:53 (median ≈ 10:00). Crystal Caverns runs take 80–100 s each, 54–83 s of them dead | Same | 🔴 "Multiball" is the genre's signature spike and comes at minute 10 |
| **15:00** | Biome 2 gate broken around 14:26–15:51. Runs hit the 180 s sim cap | Same | 🟠 Runs too long and too idle. 2nd midgame ad at about 8:00, 3rd at about 10:30 |

**Dry spells (2+ minutes with nothing new):** about 2:15 → 5:30 (one long run, no unlock) and about 5:40 → 8:30 (grinding the gate). They line up exactly with the observed 5–6 minute stall.

---

## 3. Mobile Crash & Memory Forensics Report

### 3.1 Measured memory budget (390×844, DPR 3, real build)

| Consumer | Now (measured) | Source | After v1.1 (target) |
|---|---|---|---|
| BGM PCM, 4 tracks × ~75–101 s, stereo Float32, 48 kHz | **120.9 MB**, decoded together within 85 ms of the first touch | `MusicEngine.ts:482-505` | **~0–2 MB** streamed via `<audio>`, or ~27 MB (one track, lazy) |
| SFX PCM, 45 samples | ~4.1 MB | `AudioEngine.ts:366-387` | ~4 MB (fine) |
| Decoded images (98, all biomes and skins) | **19.4 MB** (GPU upload can double it) | `SpriteAtlas.ts:240-255` | ~8 MB (load biome 1 + equipped skin first, the rest lazily) |
| Canvas backbuffer | **11.3 MB** (1170×2532), roughly ×2–3 with compositor buffers | `ViewportManager.ts:45, 75-76` | 5.3 MB at DPR 2 (780×1688), 3.9 MB at 1.75 |
| JS heap | 4–9 MB, stable over 90 s; DOM 900–5,300 nodes oscillating and GC'd; listeners stable at ~250–340 | CDP metrics | unchanged |
| **Game-controlled total** | **≈ 165–195 MB** | | **≈ 25–45 MB** |

The CrazyGames page around the iframe (site JS plus ad SDKs) shares the same process budget. On 2–3 GB Android phones and older iPhones, a single-tab spike of more than 150 MB plus an ad creative is enough for an OOM kill or a background-tab discard. Either is reported as a "gameplay crash". The burst decode happens **at the exact moment of the first shot**, because `unlock()` runs on the first pointer event (`main.ts:336, 520`).

### 3.2 Pull-to-refresh, gestures and orientation

| Check | Finding | Risk |
|---|---|---|
| `html, body` `overscroll-behavior`, `touch-action`, `user-select` | `none / none / none` (`index.html:29-32`, confirmed via computed style) | ✅ Low |
| `#game-canvas` `touch-action` | `none` (`index.html:44`) | ✅ |
| `#app`, `#ui-root`, `.rm-scroll-area` | `overscroll-behavior: auto`. Effective touch-action is intersected with `body: none`, but scroll containers (shop list) can still chain overscroll | 🟡 Low |
| Touch listeners | Only a `touchend` on `window` for the iOS audio resume (`AudioEngine.ts:224`). **No `touchmove` with `{passive:false}` and `preventDefault()`.** Input uses Pointer Events plus pointer capture (`InputManager.ts:65-73, 123-127`) | 🟡 Belt-and-braces gap on iOS Safari and in-app browsers that only partly honour `touch-action` |
| `user-scalable=no` | Present (`index.html:7`), but ignored by iOS Safari ≥ 10. Pinch and double-tap are only stopped by `touch-action:none` | 🟡 |
| Multi-touch | A second pointer is ignored during a drag (`InputManager.ts:116`). `pointercancel` and `blur` clean up aim state (`InputManager.ts:97-105, 168-175`) | ✅ |
| Portrait → landscape flip mid-session | Playwright flip 390×844 → 844×390 → back: **0 errors**, canvas re-sized to 2532×1200 | ✅ |
| Physics NaN | Velocity clamp guards zero speed (`PhysicsEngine.ts:273-276`); normals guarded (`411-412`); Mag-Pulse `Math.max(1, len)` (`1208`) | ✅ No NaN path found |
| Background or lock screen | `GameLoop` pauses and discards backlog (`GameLoop.ts:24-35, 63-66`). No errors on resume | ✅ |
| **Progress lost on a crash** | Run coins go into `save.coins` live (`main.ts:655-658`), but `persistSave()` runs only on run end or purchase (`main.ts:1356` etc.). No `pagehide` / `visibilitychange` save exists (grep: none). **An OOM during a 90–160 s run destroys the whole run's coins and depth** | 🔴 Converts crashes into churn |
| Crash telemetry | No `window.onerror` / `unhandledrejection`; `void app.boot()` has no catch (`main.ts:1966`) | 🔴 Flying blind |

**Conclusion:** pull-to-refresh is mostly guarded on Chrome Android and is **not** the most likely main cause. The leading suspects are, in order: (1) the 121 MB BGM decode burst at first touch, (2) DPR 3 fill-rate and GPU memory with additive blending (`globalCompositeOperation='lighter'` in 13 places in `Renderer.ts`, plus `imageSmoothingQuality='high'` every frame, `Renderer.ts:85-86`), (3) eager loading of all 98 images.

### 3.3 Exact fixes (crash rate 7.14 % → under 1 %)

1. **Stream BGM instead of decoding it.** One `HTMLAudioElement` per deck → `ctx.createMediaElementSource()` → existing `musicDuckGain`. Crossfade two decks.
   - Fallback if WebAudio-only is required: decode **only the current biome's track, only once `getBiomeAtDepth` changes**, and drop the previous buffer.
   - Files: `MusicEngine.ts:372, 395-398, 482-537`.
2. **Cap DPR**: `Math.min(isTouch ? 2 : 2, devicePixelRatio)`. Optionally drop to 1.5 automatically when the frame time p90 exceeds 22 ms. File: `ViewportManager.ts:45`. Set `imageSmoothingQuality='low'` on touch (`Renderer.ts:86`).
3. **Lazy-load biome 2–6 sprites and unowned skins** (`SpriteAtlas.ts:240-255`). Boot with biome 1, the turret, the equipped skin and the VFX only.
4. **Defer SFX decoding.** Decode the ~12 SFX needed in biome 1 right away and the rest on `requestIdleCallback`, at most 4 at a time (`AudioEngine.ts:376-387`).
5. **Save on `visibilitychange:hidden`, on `pagehide`, and every 10 s while RUNNING** (`main.ts:216-227`, add a timer in `fixedUpdate`).
6. **Belt-and-braces touch guard**: `canvas.addEventListener('touchmove', e => e.preventDefault(), {passive:false})`, plus `overscroll-behavior: contain` on `#app`, `#ui-root` and `.rm-scroll-area`.
7. **Crash telemetry**: global `error` + `unhandledrejection` handlers that keep the last 20 messages in `localStorage` and show them in the debug overlay; `app.boot().catch(showFatalRetryScreen)`.

---

## 4. Prioritized Patch v1.1 Blueprint (ranked by KPI impact ÷ engineering effort)

### Tier 1 — Immediate conversion and crash killers (ship within 24 h)

| # | Change | Files and lines | Effort | KPI |
|---|---|---|---|---|
| **1.1** | **Mobile "touch-to-aim" default.** Touch anywhere below the turret line aims at the finger with a live trajectory; dragging adjusts; release fires; dragging above the turret line cancels (that is today's `'direct'` path, `InputManager.ts:240-270`). Default **`direct` on all devices**; keep Slingshot as an opt-in setting. Add a **tap-to-fire** fast path: pointerup within 250 ms and under 12 px fires at the finger's angle | `main.ts:1907-1911`, `InputManager.ts:107-131, 240-270` | S | Mobile conversion, first-minute quits |
| **1.2** | **Make the FTUE truthful.** Replace the downward `rmPull` hand and down arrow with a **pulsing finger on the TNT** and "TAP THE TNT!" text. Keep the 2-bounce glowing preview the renderer already draws (`trajectorySecondImpact`) | `FTUEOverlay.ts:43-53`, `styles.ts:504-507, 537-540` | XS | Same |
| **1.3** | **Run-1 aim assist and payout floor.** While `runsCompleted === 0`, bend the launch angle up to 15° toward the FTUE TNT, and top up the run payout to ≥ 40 coins ("FIRST DIG BONUS!") | `main.ts:566-572, 1332-1345` | S | Shot-1 dopamine (8/20 → 20/20 afford an upgrade) |
| **1.4** | **Stream BGM, cap DPR at 2, lazy sprites, staggered SFX decode** (§3.3 items 1–4) | `MusicEngine.ts`, `ViewportManager.ts:45`, `SpriteAtlas.ts`, `AudioEngine.ts` | M | Crash rate, fps |
| **1.5** | **Persist on hide, pagehide and every 10 s mid-run**; add global error handlers and a boot catch | `main.ts:216-227, 1959-1966` | XS | Crash → churn conversion, observability |
| **1.6** | **Kill bumper pinball.** Bumper hits stop resetting the stall watchdog (remove `AntiSoftlock.onBlockHit` at `PhysicsEngine.ts:430`; use a "soft progress" flag); Mag-Pulse stops resetting it (`PhysicsEngine.ts:1215`); cap bumper bonus bounces at +6 per orb per run | `PhysicsEngine.ts:425-430, 1215`, `AntiSoftlock.ts:48-57` | S | Playtime quality, 5-min cliff |
| **1.7** | **Auto hyper-speed.** No block broken for 3 s → 2×; 6 s → 3×; 10 s → auto-recall with coin vacuum ("SHAFT CLEARED!"). Stop resetting the speed to 1× on every launch (`main.ts:1006`); remember the player's choice | `main.ts:386-390, 1006, 1104-1330`, `GameLoop.ts:38-40` | S | Dead time 45 % → under 10 % |
| **1.8** | **Mobile skill prompts.** Hide "[SPACE]" and "[E]" on touch (`HUDController.ts:174, 181, 412`). On runs 1–5, show an in-world pulsing **"TAP TO SLAM!"** ring on the blade the first time Mag-Pulse is ready, auto-dismissed after the first use | `HUDController.ts`, `main.ts:904-932` | S | Skill discovery, run payout |
| **1.9** | **Fix the streak day-skip bug** (below) | `RetentionSystem.ts:93-114` | XS | D1 integrity |

**Streak bug, reproduced headlessly:** claim Day 1, then on Day 2 boot twice and claim. Result: `streak.day = 4`, granted the **Day 4** reward (1,500 coins). Cause: `syncLoginStreakState` adds +1 day on **every** call while `lastClaimDate` is still yesterday — once per boot (`main.ts:210`) and again inside `claimDailyLoginReward` (`RetentionSystem.ts:113`). Fix: derive `day` from `lastClaimDate` without mutating it, or store `streakDayForDateKey`. Also start the streak on first launch even if the player never opens the Streak modal; today they stay on Day 1 forever.

### Tier 2 — Playtime doublers (5m 27s → 11 min+)

| # | Change | Spec |
|---|---|---|
| **2.1** | **Inline Quick-Upgrades in `RunSummaryModal`** | Above "Launch Again", show 3 upgrade chips: the cheapest affordable, the best-value pick, and the next big spike (Multi-Orb) with a progress ring if unaffordable. One tap buys it: coin deduction, a coin-fly animation, `playUpgrade()`, a "+1 ▲ DMG 20 → 34" diff, and the chips re-render in place. **Space or Enter = Launch Again.** Keeps the Upgrades button for the full shop. Files: `RunSummaryModal.ts:9-23, 82-119`; pass `economy` and an `onBuy` callback from `main.ts:1409-1449` |
| **2.2** | **Skip the summary for short runs** | If the run lasted under 8 s and there is no new best, no unlock and no perk: no modal. Show a 1.2 s toast "+52 🪙" over the shaft, keep the quick-upgrade chips docked at the bottom, and return straight to AIMING. Cuts the first-90-second modal count from about 6 to 0–1 |
| **2.3** | **Live desktop quick-upgrade strip (≥ 900 px)** | Replace the right-flank menu stack (Upgrades / Achievements / Quests / Streak / Leaderboard, screenshot `desktop_01_first_frame.png`) with live rows for the 6 core upgrades: icon, level, cost and a buy button, plus 1–6 keyboard shortcuts (the handler already exists at `InputManager.ts:310-314` but only works in SHOP, `main.ts:587-588`; **allow it in AIMING and RUN_SUMMARY**). Move the menus to a compact icon row |
| **2.4** | **Next-goal bar on summary and HUD** | One bold bar, picked in this order: boss gate HP left (from `save.bossGateHpByBiome`) → "Boss 63 % destroyed — finish it!"; next Multi-Orb level → "38 🪙 to 2× BLADES"; next skin, biome or drone. Files: `RunSummaryModal.ts`, `HUDController.ts:326-327` (the depth-only bar today) |
| **2.5** | **Fever / Frenzy** (none exists today; grep finds no fever system) | 15 hits within 3 s, or 2 TNTs within 2 s, triggers 6 s of FRENZY: 2× coins, a screen-edge glow, the blade trail at full brightness, music filter fully open (`MusicEngine` intensity can go above `'running'`), and a "FRENZY ×2" counter. Retriggers extend it. Files: `main.ts:621-720`, `JuiceSystem.ts`, `MusicEngine.ts:584-622` |
| **2.6** | **Multi-Orb at minute 1–2, visible orb size** | See §5 for the numbers |
| **2.7** | **Per-run layout variety** | Pass `seed: hash(runsCompleted, dayKey)` into `generator.reset` (`main.ts:988-994`); keep the FTUE cluster only when `runsCompleted === 0` (`ShaftGenerator.ts:63, 92`) |
| **2.8** | **Midgame ad pacing** | Grace 180 s → **300 s**, cooldown 150 s → **240 s**, and never directly after a run shorter than 20 s or right after the summary of a dead-time run (`adConfig.ts:10-11`, `main.ts:1470-1484`). Trade-off: fewer interstitials in minutes 3–8 in exchange for sessions that survive to minute 10+ |
| **2.9** | **Announce the drone and the first perk** | A 1.5 s "DRONE ONLINE!" banner the first time `isDroneUnlocked` flips (`EconomySystem.ts:118-123`). Nothing celebrates it today |

### Tier 3 — D1 retention multipliers (→ 15 %+)

| # | Change | Spec |
|---|---|---|
| **3.1** | **Save-sync hardening** | (a) mid-run and hide saves (1.5); (b) `resolveSaveConflict` (`SaveManager.ts:215-220`) also prefers the save with the higher `maxDepthMeters` / `unlockedBiomeIndex` on ties; (c) on SDK-init timeout, retry `loadCloudData()` once 5 s later and merge (today the offline fallback disables cloud load **and** save for the whole session, `PlatformSDK.ts:394-402`); (d) a `storage` event listener so a second tab reloads instead of overwriting progress |
| **3.2** | **Offline Auto-Drill teaser** | Unlock offline earnings after **1 run**, not 3 (`gameConfig.ts:690`). Raise `OFFLINE_MAX_HOURS` from 4 to **10** so an overnight absence pays the full haul (`692`). On every summary from run 3 onward: "⛏ Your drone drills while you're away: ~1,240 🪙 by tomorrow" |
| **3.3** | **Day 2 reward preview** | On the summary and the pause screen: "Day 2 tomorrow: 🎁 +1 Damage Level + 500 🪙". Make Day 2 stronger than "+1 Damage Level" alone (`gameConfig.ts:694-702`). Auto-open the streak claim on the first boot of a new day; don't hide it behind the "Streak" button |
| **3.4** | **Daily Gold-Rush shaft** | A seeded daily layout (dayKey seed), 3× ore, one shot per day, with a countdown "Resets in 07:12:44" (no countdown exists today). The existing 3 daily quests + mega-chest (`RetentionSystem.ts:20-91`) get a countdown and a badge on the summary |
| **3.5** | **Collection pull** | On the summary and in the elevator, show locked biomes 2–6 as silhouettes with "Unlock at 150 m". In the shop, show locked skins (Magma Cutter, Tesla Rotor, Void Reaper, `gameConfig.ts:597-686`) with progress bars from their mastery stat or biome requirement |

---

## 5. Exact Economy & Curve Tuning Table (`gameConfig.ts`)

**Current baseline (measured):** Run 1 average 23.8 coins (0–71), first upgrade 25 coins, 2nd blade at 480 coins (≈ minute 10), Boss 1 at median ≈ 8:36.

| Parameter | Location | Before | After (v1.1) | Why |
|---|---|---|---|---|
| Base bounces | `calcMaxBounces`, `gameConfig.ts:831-833` | `8 + 2·(L-1)` | `10 + 2·(L-1)` | Run 1 goes from ~2.7 s to ~4–5 s, so the payoff is readable |
| Damage cost | `gameConfig.ts:392-393` | 25 × 1.32^(L-1) | **15** × 1.30^(L-1) | 20/20 Run-1 shots (with the 1.3 floor) afford an upgrade |
| **Multi-Orb cost** | `gameConfig.ts:410-411` | **480** × 1.56 | **90** × 1.80 (Lv2 90, Lv3 162, Lv4 291, Lv5 525, Lv6 945) | 2 blades by run 3–4 (≈ 1:00–1:30) instead of ≈ 10:00; 3 blades by about 3:00 |
| Orb size per level | `calcOrbRadius`, `gameConfig.ts:839-841` | +0.75 px (≈ +5 %, invisible) | **+2.0 px for Lv 2–10**, then +0.75 | Visible blade growth in minutes 1–5 |
| Ore value per level | `calcOreValueMultiplier` (`:856-859`) | +16 % | +20 % | Faster early coin feel |
| Run-1 payout floor | new, `main.ts` finishRun | none | top up to 40 coins on `runsCompleted === 0` | Guarantees the first upgrade |
| Bumper bounce bonus / max hits | `gameConfig.ts:141-142` | +2 / 5 hits | **+1 / 3 hits**, plus watchdog fix 1.6 | Ends the pinball dead time |
| Auto-speed ramp | new | none | 3 s no-break → 2×, 6 s → 3×, 10 s → recall | Dead time 45 % → under 10 % |
| Drone free unlock | `gameConfig.ts:195` | 100 m (median 2:12) | **75 m** plus a "DRONE ONLINE" banner | A delight beat inside minute 2 |
| Drone Bay first purchase | `calcUpgradeCost`, `:780-782` | 144 (240 × 0.6) | unchanged | Already fine |
| Biome-1 boss core HP | `ENTITY_STATS.boss_core` (`:169`) via `calcBlockHP` | 30× → ≈ 2,047 HP per core at 150 m (≈ 6.1k total) | **18× for biome index 0 only** (≈ 1,228 per core, 3.7k total) | Boss 1 at about **4:30–5:30** instead of ≈ 8:36, landing the biggest milestone before the cliff |
| Vault interval | `gameConfig.ts:201` | every 50 m | **first at 25 m**, then every 50 m | First relic draft inside minute 1 |
| Midgame ad grace / cooldown | `adConfig.ts:10-11` | 180 s / 150 s | 300 s / 240 s | Keeps the 5-min interstitial off the cliff |
| Offline unlock / cap | `gameConfig.ts:690-693` | after 3 runs / 4 h / 15 min minimum | after 1 run / 10 h / 10 min minimum | An overnight haul exists for every D0 player |

**Target human-paced curve after v1.1** (a projection, to be validated by the test in §6):

| Run | Approx. time | Expected moment |
|---|---|---|
| 1 | 0:10 | ≥ 40 coins → Damage Lv 2 |
| 2–3 | 0:40 | Damage Lv 3, first vault draft at 25 m |
| 3–4 | 1:15 | **2 blades** |
| 5–6 | 2:00 | Drone online, 3 blades about 3:00 |
| 7–9 | 4:30–5:30 | Boss 1 broken → Crystal Caverns + Emerald skin unlock (`gameConfig.ts:583-596`) |
| — | 8:00 | Boss 2 approach |
| — | 10–15 min | Biome 3 |

---

## 6. Ready-to-Execute Verification Plan

### 6.1 Vitest (headless, real physics) — add to `tests/`

| Test file | Assertion |
|---|---|
| `input-gestures.test.ts` | Feed `InputManager` synthetic PointerEvents with the mobile default mode: **tap below turret → `onLaunch` called**; drag toward target → launch at the finger angle; drag above turret line → cancel |
| `ftue-shot1.test.ts` | Sweep 20 angles −35°…+35° on a fresh save with Run-1 assist: **≥ 18/20 destroy the FTUE TNT, 20/20 end with `save.coins ≥ cost(damage Lv2)`**, average Run-1 length 3.5–7 s |
| `dead-time.test.ts` | Reuse the sim loop with the 12 seeds from this audit: per run, **seconds without a block break (beyond 2 s gaps) are ≤ 10 % of flight time**, and **no run exceeds 75 s** before Biome 3 |
| `session-pacing.test.ts` | Average-human model: **Multi-Orb Lv 2 by 2:00, drone by 2:30, Boss 1 broken by 6:00** in ≥ 10/12 seeds; no 2-minute window without an unlock event in minutes 0–10 |
| `layout-variety.test.ts` | Two consecutive `resetShaft` calls with `runsCompleted` 3 and 4 produce **different** entity signatures; `runsCompleted === 0` still contains the FTUE TNT at (row 5, col 4) |
| `retention.test.ts` (extend) | Day-2 double boot then claim → `loginStreak.day === 2` and exactly the Day-2 reward is granted; boot on a day with no claim never changes `day`; streak starts without opening the modal |
| `save.test.ts` (extend) | `visibilitychange:hidden` and `pagehide` call `saveLocal` with run coins included; the RUNNING 10 s autosave fires; conflict resolution prefers higher depth or biome on equal coins |
| `music-memory.test.ts` | With a fake `AudioContext`, `attach()` decodes **≤ 1 BGM** (or zero with media-element streaming); changing biome releases the previous buffer |
| Fix existing harness | `tests/autonomous-playtest.ts:92` must use the real `InputManager` math, not `Math.abs(dyCss)`; raise the 40 s run cap (`:351`) to 180 s and **assert** dead time instead of hiding it |

### 6.2 Playwright (CrazyGames build, mocked SDK v3 with timestamps) — `scripts/pw-audit/`

| Scenario | Pass criteria |
|---|---|
| **Boot** (390×844 @ DPR 3, 907×510) | `init` → `loadingStart` ≤ 250 ms after `init` resolves; `loadingStop` ≤ 1.5 s on throttled "Fast 3G"; `loadingStart` < `loadingStop` < first `gameplayStart`; no white frame (screenshot at 50 ms has a dark background) |
| **Gesture matrix** (mobile) | Tap on TNT, drag toward target and the FTUE-demonstrated gesture **all fire within 350 ms**; drag above turret cancels |
| **First minute** (both) | Within 60 s of `loadingStop`: ≥ 1 upgrade bought, ≤ 1 full-screen modal shown, ≥ 2 shots fired |
| **Memory** (mobile @ DPR 3) | After the first shot + 5 s: decoded audio ≤ 10 MB (hooked `decodeAudioData`), canvas ≤ 1,560×1,688 at DPR 2, decoded images ≤ 10 MB at boot |
| **90 s stress** (8 blades, drone, Mag-Pulse spam, perks, shop) | 0 `error`/`unhandledrejection`; heap ≤ 20 MB with no monotonic growth over 3 samples; listener count stable ±20 %; fps ≥ 80 % of the DPR 1.5 baseline |
| **Dead-time watchdog** | Seeded mid-game save: no 10 s window without a block break or a coin, and auto-speed visibly reaches 2× / 3× |
| **Persistence** | Mid-run `page.reload()` after 15 s → coins after reload ≥ coins at reload minus the last 10 s autosave window; switching to a second tab and back never lowers `totalCoinsEarned` |
| **Streak** | Freeze the clock at D1, claim, advance to D2, reload twice, claim → the Day-2 reward text is granted |
| **Orientation** | Flip portrait → landscape → portrait during RUNNING: 0 errors, aim state not stuck (`getIsDragging() === false`) |
| **Ad pacing** | No `requestAd:midgame` before 300 s of session time, and never within 2 s of a summary for a run under 20 s |

### 6.3 Release gate for the v1.1 Basic Launch update
1. `npx vitest run`: all existing 56 tests plus the new ones above pass.
2. `npm run build:crazygames` passes the packaging audit (`scripts/package-portals.mjs`).
3. Run the Playwright suite on the produced `dist/crazygames`; attach screenshots of the boot frame, the FTUE, the summary with quick-upgrades, and the desktop flank.
4. Upload, then check CrazyGames' developer stats 48 h later. Focus on **"Played 1+ min" / "Playing started"** (target ≥ 75 % from 59 %) and the **mobile gameplay crash rate** (target < 1 %). Re-read every number against the small-sample caveat above until there are more than 500 plays.
