# Screen flow

Which screen the player is on and how they move between screens: menu, how-to, waiting, Countdown, Match, the end screens and Rematch. Pure logic in `src/flow/`: it draws nothing, owns no timers (time moves only through `update(dt)`), and talks to the world through the player's calls and a `FlowNetwork`. The screens themselves are built from the approved prototypes in a later ticket and just render `flow.state()`.

| File | What it is |
|---|---|
| `ScreenFlow.ts` | The state machine. |
| `types.ts` | `FlowState`, `NetworkEvent`, `FlowNetwork`, `FlowConfig` and its defaults. |
| `FakeNetwork.ts` | An in-memory backend (`FakeBackend`) that pairs players, for tests and for building screens before the real network exists. |

## Screens (`flow.state().screen`)

| Screen | Details | Leaves when |
|---|---|---|
| `menu` | `serversResting`, `language` | `choose(...)`, `practise(kind)`, `joinInvite(code)` |
| `howto` | `kind`, `secondsLeft` | `confirm()` (Enter) or after 30 s |
| `waiting` | `kind`, `phase` (`searching` / `connecting`), `inviteLink` (Private) | `cancel()` (Q), `practise(kind)` (while `searching`), `matched` then `connected`, errors, opponent leaves |
| `countdown` | `mode`, `secondsLeft` (5 s) | ends into `starting` |
| `starting` | `mode`, `run` (Practice) | the screen-off / black / screen-on gap (1.8 s); the Match begins when it ends |
| `match` | `mode`, `link`, `run` (Practice) | `matchEnded(result)` (called by the app), the opponent leaves, `leavePractice()` (Practice, Esc) |
| `end` | Practice: `result` (`practiceOver`, or `won` / `lost` with power-ups), `run`. Online: `result` (`won` / `lost` / `peace`), `kind`, `rematch` | Rematch, `searchAgain()`, `backToMenu()`, `playAgain()` and `leavePractice()` (Practice) |
| `opponentLeft` | `during` (`waiting` / `countdown` / `match`), `youWin` (only in the Match), `kind` | `searchAgain()` (Public), `backToMenu()` |
| `error` | `reason`: `connectFailed`, `inviteFull`, `inviteExpired`; `kind` | `searchAgain()` (Public connect error), `backToMenu()` |

## Rules

- **Practice:** menu → the `starting` gap (TV off, 1 s black, TV on; **no Countdown, no how-to**) → Match. `practise(kind)` starts it: `classic`, or `powerUps` against the computer. Ends in a results screen; play again goes straight to the gap again, with the same kind.
- **Practice while waiting:** `run.wait` is the search (or Invite) that stays open behind the run, null when there is none. `searchOf(state)` gives the open search, on the waiting screen or behind Practice.
  - `practise(kind)` from a wait that is still `searching` keeps it open: nothing is sent to the network.
  - `searchWhilePractising()` joins the Public queue from a run's results, or as a run starts from the menu (`practise(kind, true)`), with no how-to; only if `canSearch()` (no search open, servers not resting).
  - `matched`, `connected` or a search that fails stops Practice at once, in the gap, in the run or on the results, and goes on as from the waiting screen.
  - `leavePractice()` goes back to the open search, else to the menu. `backToMenu()` on the results ends the search.
  - `waitedSeconds()` is the time of the whole search, Practice included.
- **Public:** how-to → `joinQueue(language)` → `matched` (connecting, 10 s to be confirmed or `connectFailed`) → `connected` → Countdown → `starting` → Match.
- **Private:** host: `createPrivate` → `inviteCreated` shows the link. Guest: `joinInvite(code)` skips the menu, then how-to, then `joinPrivate(code)`; a full or expired link is an error screen. `cancel()` and leaving are quiet (`network.leave()`).
- **The opponent leaves** (`opponentLeft`, or `opponentDisconnected` outside a Match): the `opponentLeft` screen, `youWin` true only in the Match. In a Match the state carries `link`: `ok`, `away{secondsLeft, losses}` (their signal is lost: **10 s** of grace, then the player wins) or `back{secondsLeft}` (they are back: `opponentReconnected{resumeIn}` starts a **5 s** resume countdown that ends at the same moment on both sides; the grace is paused). Everything is held while `link` is not `ok`. A drop during `back` counts as another loss. **The 3rd signal loss in a Match gives no grace**: `opponentLeft` at once with `keptDropping: true` (losses are counted per Match, reset at each Countdown). Rematch is not offered on `opponentLeft`.
- **Rematch** (online end screen), as decided in the Rematch prototype ticket:
  - **Window (Public only): 10 s** after the Match to propose (`available.secondsLeft`); Private has no timer (`null`).
  - **A request** (mine: `waiting`; theirs: `incoming`) starts its own **10 s answer time** (`answerSecondsLeft`), always in full even if the window ran out; the window keeps counting in the background.
  - **Both propose, or an accept** → a new Countdown at once (same seeds, no how-to). Proposing while theirs is open counts as accepting.
  - **No answer in time** → a `notice` (`noAnswer` for my request, `tooLate` for theirs) for 2.4 s, then the options come back if the window is still open (or Private), else `closed`.
  - **Declined** (they deny mine, or I deny theirs) → a `declined` notice, then **Public: closed** (only Search new match / Menu), **Private: the options again**.
  - **Cancel** (`cancelRematch()`, only while `waiting`) tells the opponent and returns to the options (their `incoming` disappears).
  - **Opponent leaves** → `opponentLeft`. A proposal that arrived in time stays open past the window.
  - **Hold:** `holdRematch(true)` pauses all Rematch clocks; the host holds them while an ending scene plays and releases them when the end screen swaps in, so the player gets the full window.
  - Timings are `FlowConfig` (`rematchWindowSeconds`, `rematchAnswerSeconds`, `rematchNoticeSeconds`). Network messages: `propose`, `accept`, `decline`, `cancel`.
- **Servers resting:** `setServersResting(true)` blocks Public, Private and invite joining on the menu (Practice works) and sends a how-to or a still-searching wait back to the menu. In Practice only the search ends: the run goes on and leaving it goes to the menu. A Countdown, Match or Rematch already under way is not interrupted.

## Wiring it

`flow.state()` each frame tells the app what to show. When it enters `match` the app creates a `MatchEngine` / `MatchSession` and, when the engine's status leaves `running`, calls `flow.matchEnded(...)`. The real `FlowNetwork` (Lambda matchmaking plus the WebRTC channel) replaces `FakeBackend` later. Timings are `FlowConfig` (`DEFAULT_FLOW_CONFIG`).
