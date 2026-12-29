# Screens and the app host

How the app is put together: the flow decides *which* screen, the screens *draw* it, the host runs them. Code in `src/screens/`, the entry in `index.html` + `src/main.ts`.

| Piece | What it does |
|---|---|
| `src/flow/ScreenFlow` | Decides which screen is up and how screens connect ([screen-flow.md](screen-flow.md)). Draws nothing. |
| `src/screens/ScreenHost` | A `GameSession` the `AppShell` mounts. Each frame it advances the flow, draws the screen the flow is on, plays the screen-change effect when the screen changes, and locks input while it plays. On the Match screen it runs a Match session (from the `createMatch` function it is given), feeds its events and snapshot to the game scene, flashes GO, and tells the flow when it ends. |
| `src/screens/ScreenTransition` | The timeline of one effect (ramp up, swap the screen while the picture is hidden, optional hold, ramp down) and `transitionFor(prev, next)`, the rule for which effect plays. |
| `src/screens/Screen`, `ScreenSet` | A screen = `draw(text, t, state)` + optional `enter` and `onKey`. One per flow screen. |
| `src/screens/draw.ts` | Helpers every screen shares: the 128×45 grid size, `wrap`, `formatClock`, `centered`, `twoTone`, `box`. |
| `src/screens/menuScreen.ts`, `howtoScreen.ts`, `waitingScreen.ts`, `countdownScreen.ts` | The approved designs: main menu (layout B), how-to (layout B, plus a POWER-UPS panel whose demo shows another power-up each time around), waiting (terminal style C3), Countdown (variant A: a huge 5 to 1, never 0). Specs: the closed prototype tickets. |
| `src/screens/content.ts` | The screens' pure logic, tested: menu selection rules, online-count placeholder, the waiting log and tips, the how-to demo timeline, and the game name (`TYPE` + `WING`) and sponsor link. |
| `src/screens/simpleScreens.ts` | Plain versions of every screen. `main.ts` overrides the ones that have an approved design; Opponent-left and error stay plain until their builds; the end screen hands off to the Practice game over (`practiceEndScreen.ts`) or the online end screens (`endScreens.ts`,  the approved Win, Lose and Peace designs with the Rematch menu: `rematchMenu.ts`, status line, choices with arrows/hjkl + Enter, window or answer-time bar). |
| `src/dev/devKeys.ts` | Dev-only (`import.meta.env.DEV`): Ctrl keys that play the opponent and the network against the in-memory fake, so the whole flow can be walked alone. |

## Screen-change effects

The shader (`SCREEN_TRANSITION { mode, level }` in `src/render/ScreenFilters.ts`) has four modes; the app uses two, as decided in the prototype tickets:

- **Glitch** (`GLITCH`, 0.3 s: 0.13 out, 0.17 in) for every menu navigation.
- **TV off / on** (`TV_OFF_ON`: 0.35 s off, a **1 s black hold**, 0.45 s on = the flow's 1.8 s `starting` gap) between the Countdown and the Match. The Match scene is drawn from the `starting` state on, so it appears when the picture is back.

Input is locked while an effect runs (`ScreenTransition.active`), and typing is only enabled on the Match screen.

## Showing a text screen

`GameView.setScreen(draw)` makes the view hide the game scene, clear the text grid and call `draw(text, dt)` before the ASCII pass, so the CRT filters apply. `setScreen(null)` returns to the game scene. `GameView.setOverlay(draw)` draws extra text over the game scene (the GO flash). The prototypes reached into the view's private fields to do both; these are the real APIs.

## Practice: the choice, and practising while waiting

- **Menu:** the Practice card opens a choice in place of the cards: `[1] WITH POWER-UPS` (selected first) and `[2] CLASSIC` (1 / 2, or arrows / hjkl + Enter; Esc or Q goes back). Then it asks `SEARCH FOR A REAL OPPONENT WHILE YOU PLAY?`: yes joins the Public queue as the run starts. While the servers rest it starts without asking.
- **Waiting screen** (Public and Private, until an opponent is found): the same two under `WHILE YOU WAIT, PLAY A PRACTICE MATCH`. The search or Invite stays open, and `ELAPSED` counts the whole search, Practice included.
- **During a run**, notes in the top corners: the open search on the left (`SEARCHING FOR AN OPPONENT`, or `WAITING FOR YOUR FRIEND`; nothing without one) and `[ESC] LEAVE PRACTICE` on the right. Esc is never part of a word; Q is a letter there. Esc goes back to the open search, else to the menu.
- **An opponent is found:** the run, its ending or its results give way at once to `OPPONENT FOUND!` and the Countdown. Keys don't reach the new screen for 2 s, as the player was in the middle of a word.
- **Results:** Classic keeps its Game Over screen; with power-ups it is Win or Lose against the computer, with the stats of an online Match. Choices: Play again, Find a real opponent (`1`) and Menu; with a search open, Play again and Back to waiting.

## The Match screen

The flow's `starting` gap (the TV effect) draws the game scene idle (nothing flying). When the flow reaches `match`, the host calls `createMatch(mode)`, attaches the typing input, starts the session and, for online Matches, flashes a green **GO** over the scene for 0.9 s (it blinks 8 times a second). Practice has no Countdown (menu or waiting screen → the TV gap → Match), so it has no GO either. Input is on only from then on. When the session's status leaves `running` (`won`, `lost` or `peace`), the host calls `flow.matchEnded(status)` and the flow moves to the end screen; the session is disposed once that screen is up.

**Power-ups** (online Matches and Practice with power-ups, [power-ups.md](power-ups.md)). **Tab** uses the next held one; it does nothing else on this screen, and the browser's own Tab (moving the focus) is blocked. `src/powerups/PowerUpLayer.ts` draws them over the game scene, from `MatchSession.arena` and `takeArenaEvents()`: the held ones as icons on the right at eye level, a banner when either player uses one (mine on the left, the opponent's on the right), `TYPE IT TO FIRE!` over a Loaded Attack word, and each power-up's own look.

**Opponent left** (`opponentLeftScreen.ts`, layout 1 of the Disconnect prototype): a framed terminal box, `OPPONENT LEFT` / `CHANNEL CLOSED`, the message by where it happened (waiting / Countdown / Match, or "connection kept dropping"), `>> YOU WIN <<` only in a Match (else `NO RESULT`), and the choices: Public Search again / Menu, Private Menu (arrows or hjkl + Enter). It is reached with the shared glitch, no win animation. No Rematch (the opponent is gone).

**Link effects** (`src/screens/linkFx.ts`, pure timelines; drawn by `src/view/linkFxDraw.ts`). While the flow's `link` is `away` the host gives the view `setLinkFx({kind:'away', t, secondsLeft, losses})` (`t` restarts with each loss): a glitch burst, `WEAK SIGNAL`, the held Word bullets flicker out and stay hidden, static spreads over the Enemy ship (it flickers out), `ENEMY SIGNAL LOST`, the `RECONNECTING` bar with seconds left, `THEIR WORD BULLETS ARE HELD IN FLIGHT`, and `SIGNAL LOSS n OF 3` (red with the warning from the 2nd). While `back`: their words reappear for a 0.8 s beat with a green `ENEMY BACK`, then the digits 5 to 1 (red for the last 2) run in front of the words over a soft dark oval; the whole window is `RESUME_SECONDS` (5.8 s) and both sides end it together. The "in front of the words" part is `GpuAsciiRenderer.setFront(...)`: scaled text runs are drawn after the Word-bullet overlay, with the oval between.

**Endings.** A Match or Practice run that ends does not cut to the end screen: the flow is on `end` at once, but the host keeps the game scene up and plays the ending (`src/screens/endings.ts`, pure timelines) with input off, then changes screen. **Win:** the last hits land, a bigger green explosion and shake, the Enemy ship vanishes (0.5 s), glitch to the screen at 1.6 s. **Lose:** the stars slow to a stop, the Enemy ship drifts down and close and looms (lights dimming, the cockpit rumbling), then rushes up and over the player and out behind the camera, then TV off / 1 s black / on at 5.2 s. **Peace:** the Idle nudge's `PEACE IN n` label (above the Attack word) stays up as `PEACE!!` (the host reports `peaceIn: 0`), the Enemy ship flies away and the stars race past, glitch at 4.6 s. The view gets this through `GameView.setEnding(frame)`. The Rematch clock starts at the same moment for both players (`rematchClockStart`: when the loser's end screen is up), so a Win's shorter scene doesn't leave the winner's window closed while the loser can still propose; the host holds the flow's clock until then (`flow.holdRematch`). The end screens show the stats block (`matchStatsLines`, from `MatchEngine.stats()`); Lose adds ENEMY DAMAGE. **Practice** uses the same code: Classic always plays the Lose ending (it only ends when the last Life goes), a run with power-ups the Win or the Lose one. Dev keys: `Ctrl+V` win, `Ctrl+E` lose, `Ctrl+P` peace (they end the Match through the host so the ending plays).

`src/main.ts` decides what runs. **Classic Practice** runs the real `PracticeSession` (words from the game on a ramp; it measures your speed first), and its Game Over screen (variant A of the prototype) shows a huge `GAME OVER`, a **score** that counts up over 1.2 s (the difficulty level the run reached, as a second of the 0 to 600 s ramp, times 10: 0 to 6,000; 0 if the run never got past the speed measurement), then `NEW BEST!` or `BEST n` (kept in the browser, `localStorage`) and a verdict word by the difficulty reached (20 / 40 / 60 / 80 %), a 3×2 stat grid (time, difficulty, words, WPM, accuracy, best pace), and Play again / Menu (arrows or hjkl + Enter, `Q` = menu). **Practice with power-ups** runs `PowerUpSession` (`src/powerups/`), a whole Match against the computer in the browser; it doesn't touch the Classic best score. **Online** matches use `MatchSession` over a `MatchEngine` with seeded Attack words from the chosen language's word list (the seed will come from the server; for now it is local, and there is no transport, so the opponent never answers).

## Fullscreen

**F** toggles fullscreen on every screen except the Match, where F is a letter being typed (the host's `screenShown`, so the ending scene counts as the Match too); Esc also leaves it. There is no on-screen button: the menu shows `[F] FULLSCREEN` at the top right, by the title, a little larger, in yellow and pulsing until the page is fullscreen, then a dim `[F] EXIT FULLSCREEN` (the key footer lists it too). If the browser refuses (an iframe, an embedded browser), a short message shows at the top.

## Running it

To try an online Match alone, open the game in two windows side by side (a hidden one stands still): with `npm run dev` each window is its own player.

`npm run dev` serves the game at `/`, the visual sandbox at `/sandbox/` and a Match with power-ups against the computer at `/sandbox/powerups.html` (dev only, not built); `npm run build` builds the first two (the deployed site's root object is `index.html`). With `npm run dev`, Ctrl+F plays "opponent found" (with `?fake`, also while practising with a search open), Ctrl+E / Ctrl+V ends the Match as lost / won, Ctrl+D makes the opponent leave, Ctrl+L / Ctrl+B make their signal drop / come back (a held Match, no animation yet), Ctrl+M / Ctrl+A / Ctrl+X make them propose, accept or decline a Rematch, Ctrl+R toggles "servers resting".
