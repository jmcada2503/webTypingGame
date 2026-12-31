# Power-ups

Online Matches (Public and Private) have **power-ups**: some of the Word bullets flying at you glow, typing one before it lands wins a power-up, and **Tab** uses it. Practice **With power-ups** has them too, against the computer; Classic Practice has none. Code in `src/powerups/`; the words used here (Glowing word, Held power-up, Loaded, Rescue, Standing) are defined in [`CONTEXT.md`](../CONTEXT.md).

| Piece | What it is |
|---|---|
| `Arena.ts` | The rules, without a browser: two sides (`me`, `foe`), the words flying at each, what each holds, and `RULES`, all the numbers of winning. |
| `types.ts` | `PowerUp` (what every power-up implements), `Bullet`, `ArenaEvent`, `PowerUpView`, `ViewFrame`, and `POWER_UP_IDS`. |
| `items/<id>/` | One folder per power-up: its rules, look, sounds and tests. |
| `registry.ts` | The list of all of them. |
| `PowerUpLayer.ts`, `Hud.ts`, `icons.ts` | The drawing side in a Match: each power-up's own view, the held ones, the banners. |
| `coreSounds.ts` | The sounds of winning, dropping and loading one. Each power-up brings its own for the rest. |
| `Bot.ts`, `PowerUpSession.ts` | The computer opponent, and the session of a Match against it (below). |
| `main.ts` | The dev page (below). |

## The 13

*Instant* ones happen on Tab. *Loaded* ones change my next Shot: they wait on the Attack word until I type it, with no time limit.

| Power-up (`id`) | Strength | Kind | What it does |
|---|---|---|---|
| Rocket (`rocket`) | light | loaded | My next Shot reaches the opponent in 2/3 of the normal flight time. |
| Scramble (`scramble`) | light | instant | A bomb takes 0.7 s to cross, then shuffles the letters of every word flying at the opponent. They type the shuffled word exactly as shown. Later words and their Attack word are left alone; a half-typed word that changed is cleared. If nothing is flying at them, the bomb waits for the next word. |
| Screen flip (`flip`) | light | instant | The opponent's view is upside down for 5 s. Their Typed word stays upright. |
| Ink (`ink`) | medium | instant | Covers the opponent's sky: fully for 1.2 s, then it slides away for 2.2 s. Their Cockpit stays clear. |
| Hack (`hack`) | medium | instant | Hides the opponent's Attack word for 8 s. Typed from memory, it still fires. |
| Shell (`shell`) | medium | loaded | My next Shot must be typed twice: the first time only cracks the shell. |
| Shield (`shield`) | medium | instant | Breaks the next word that reaches me, so it takes no Life. It stays up until then. Can't be won while one is up or held. |
| Return (`return`) | medium | instant | The nearest word flying at me goes back to the opponent. With no word flying at me it isn't used up. |
| Freeze (`freeze`) | strong | instant | The words flying at me stop for 5 s. I can still type them. A word that just left the Enemy ship stops a moment later (at Flight 0.12). |
| Triple shot (`triple`) | strong | loaded | My next Shot flies as three Word bullets with the same word, side by side. Each one must be typed. The first one typed (the left one) glows for the opponent: it gives them a power-up, half the time Return (`RULES.favored`), else any, rolled as usual. |
| Giant word (`giant`) | strong | instant | Sends a word of 12 to 14 letters at once. It takes 1.7 times the normal flight time, and 2 Lives if it lands. |
| Big Bang (`bigbang`) | strong | instant | Clears every word flying at me: the 3 nearest go back to the opponent, the rest are destroyed. |
| Extra Life (`extralife`) | strong | instant | Gives one Life back. Won only on the last Life, once per player per Match. |

A word that goes back (Return, Big Bang) keeps what it was: a Giant word still takes 2 Lives, a Shell still has to be cracked.

## Winning one

All the numbers are in `RULES` (`Arena.ts`). They were settled by playing and by simulating Matches between players of different speeds, so change them there and nowhere else.

**Standing.** How a player is doing decides their chances. Fewer Lives than the opponent is `behind`, more is `ahead`. With the same Lives, the player with more words to defend against is behind (`wordGap`: how many more), the glowing word they just typed included. With as many words, the one whose Pace is lower by `paceGap` (0.7 letters per second) or more is behind; closer than that both are `even`.

**Which words glow.** Each normal Shot has a chance to glow for the player it flies at, by that player's Standing:

| | ahead | even | behind |
|---|---|---|---|
| Chance to glow (`glow`) | 1 in 5 | 1 in 4 | 1 in 3 |

- One of the first `glowWithin` (3) words at each player always glows, so everyone gets to see one.
- Behind, short words (up to `shortWord`, 6 letters) glow more often and long ones less, because the short ones can be reached in time.
- A Loaded Shot and a word sent by a power-up never glow.

**Which one you get.** Typing the glowing word destroys it and rolls a power-up. The Standing picks the odds of each strength; within a strength, each power-up is equally likely:

| `odds` | light | medium | strong |
|---|---|---|---|
| ahead | 57 % | 35 % | 8 % |
| even | 40 % | 45 % | 15 % |
| behind | 10 % | 40 % | 50 % |

Three rules change the roll, in this order:

1. **Last Life** (`lastLife`): with one Life left, 40 % of the time it is the Extra Life, if that player hasn't had it in this Match.
2. **Rescue** (`rescue`): behind, with at least 2 more words still flying at you, it is Big Bang 60 % of the time and Freeze 25 %. Otherwise it is rolled as usual, so it is never a sure thing.
3. **Fading** (`fade`): each time a player uses a strong power-up, that player's chance of the same one is halved, in a Rescue too. The opponent's chances don't change, and light and medium ones don't fade.

## Holding and using

- A player holds up to **2** (`SLOTS`). **Tab** uses the oldest; pressing it twice uses both. A Rescue goes first in line, so one Tab is enough.
- Winning one while holding two **drops the new one**. The held ones then flash with `FULL! PRESS TAB`.
- The held ones are drawn as **icons, never words**, so they can't be mistaken for something to type. The one Tab uses next is big, the other small. They are pixel pictures of 16 × 16, solid and with an outline and colors of their own, to be recognized without looking straight at them; `icons.test.ts` checks that no two are close.
- There are **no combos**: only one power-up is Loaded at a time. Another one used meanwhile waits for the Attack word after that.
- Both players see every use: a banner with its name and what it does, from each player's side.
- While the Match is held (the opponent's signal is lost), power-ups stand still with everything else.

## How the two browsers agree

There is no game server, so each browser runs one `Arena` with both sides in it, and **each browser is the truth about its own side only**: its Lives, the words flying at it, what is happening to it and what it holds. The other side is a copy kept up to date by messages. The copy is for drawing (Radar, Enemy ship) and for the Standing; it never decides anything. A word in the copy doesn't land there by itself: it waits for the message.

- A power-up runs in the browser of the player who uses it. What it does to that player's side is decided there and told to the other browser.
- What it does to the opponent's side (Ink, Hack, Screen flip, Scramble) is decided by the opponent's browser when the message arrives. What the user has to see, like the shuffled words, is told back.
- A word sent at the opponent has an id that both browsers use, so "destroyed", "landed", "stopped by a Shield" and "shell cracked" are about the same word on both.
- Every use is told to the other browser, because both players see it.
- Both must run the same rules. The handshake compares `ATTACK_PICKER_VERSION`, so **bump it when a rule or a message changes**, not only when the Attack-word picker does.
- A message with an unexpected shape is ignored. It must never crash or hang a Match.

The messages, besides the Match's own `shot`, `defended`, `hit`, `presence` and `peace` (`NetEvent` in `src/match/types.ts`, checked by `readNetEvent.ts`). A word is named by its Shot index, or by a text key when a power-up made it.

| Message | Sent when | What the other browser does |
|---|---|---|
| `power {id}` | I used a power-up | Shows it. Ink, Hack, Screen flip and Scramble: runs the rule on its own side. Rocket, Shell, Triple: remembers it for my next Shot |
| `throw {i, word, lives, power, slow}` | A power-up sends a word of its own (Giant word) | The word flies at that player, `slow` times slower than a normal one |
| `back {i, from}` | I sent one of their words back (Return, Big Bang) | The word leaves my side and flies at that player as it was sent |
| `word {i, now, by}` | One of their words is `gone`, `stopped` by my Shield, or its shell `cracked` | Updates its copy of my side |
| `lives {lives}` | My Lives went up (Extra Life) | Updates its copy |
| `fx {id, name, data}` | A result only I know (the letters Scramble shuffled, what Big Bang hit) | The power-up's view shows it |

As with the rest of the Match, a modified browser can lie about its own side ([match-engine.md](match-engine.md)).

`Arena` also has a mode where both sides are local. Practice with power-ups, the dev page and most of the rule tests use it.

## Adding one

1. Add its id to `POWER_UP_IDS` in `src/powerups/types.ts`, and to the copy in `infra/lambda/api/metrics.ts` (the Lambda doesn't import browser code; a test compares the two). **Deploy the backend before the site**: the server refuses a Match report that names a power-up it doesn't know.
2. Make `src/powerups/items/<id>/` with an `index.ts` that exports a `PowerUp`: `name` (up to 12 characters), `blurb` and `warning` (up to 40 each: what it does, told to the user and to the opponent), `strength`, `color`, `kind`, `sounds`, and only the hooks it needs:
   - `use` for an instant one, `modifyShot` for a loaded one;
   - `canWin`, `update`, `flightRate`, `absorb`, `block`, `arrivedInSky` for the rest of its rules;
   - `wordLook` and `view` for its look;
   - `botWants` and `botSlowdown` for the computer opponent.
3. Add it to `registry.ts` and draw its icon (16 × 16 pixels) in `icons.ts`.
4. Test the rules next to them. They must run without a browser: all drawing goes in the view.
5. If it changes the opponent's side, decide what each browser says to the other (above). Bump `ATTACK_PICKER_VERSION`.
6. Add it to the table above and to `CONTEXT.md`.

Two things to keep to: a view only draws and never changes the Match, and a power-up never touches the page. To clear a half-typed word, clear the side's `typed` through the `Arena`; the page empties the real text field by itself.

## Against the computer

Practice **With power-ups** is a Match with the same rules, words and power-ups, all in the browser: `PowerUpSession` runs an `Arena` with both sides local, and `Bot` plays the other one. The computer has a level, its typing speed, kept in the browser (`computerLevel.ts`). It begins at **twice the player's average speed**: during a new player's first Match it follows them (`ADAPT` in `Bot.ts`), later the speed is fixed for the whole Match. After a win the result asks `WANT TO PLAY AGAINST A HARDER BOT?`: yes makes it 20 WPM faster and plays at once. After a loss the next one is 10 WPM slower, without asking. A run that is left changes nothing. It is held back like a person: it hesitates when something hits it in the middle of a word, makes more typos and types slower upside down (2.2 times), under Ink (up to 3) and with scrambled words (2.2), and can't type a hacked Attack word (each power-up's `botSlowdown`). See Practice in [screens.md](screens.md).

## The dev page

`npm run dev`, then `/sandbox/powerups.html`: a Match with power-ups against the computer, with no network. It isn't part of the build. The panel on the right sets the computer's speed, how many words glow and whether Lives are lost, and uses any power-up at once for either side. Esc pauses.

In the address: `?lang=en|es`, `?auto` (start at once), `?bot=0` (the computer does nothing; any other number is its WPM), `?only=ink,rocket` (only these can be won), `?mute`.

## Measuring them

Each player's `match` record says how many power-ups they won (`pw`, dropped ones included) and which ones they used, in order (`pu`, at most 40). A `practice` record with power-ups has the same two, but the queries about power-ups leave Practice out: beating the computer says nothing about how strong one is. Two saved queries read them (`infra/lib/metrics-queries.ts`): which power-ups are used most and how often their user went on to win, and how close Matches are per day (the winner's Lives left). See Metrics in [architecture.md](architecture.md).
