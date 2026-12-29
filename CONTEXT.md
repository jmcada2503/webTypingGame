# Typewing

Typewing is a two-player typing game in the browser, played in Matches, rendered as ASCII-shaded 3D. Each player defends their ship by typing incoming words and attacks by typing their own word.

## Language

### Scene

**Cockpit**:
The player's own ship seen from inside: large, bottom center of the screen, holding the readouts and controls.
_Avoid_: Control station, control center, dashboard

**Enemy ship**:
The opponent's ship, seen small in the distance at the top center of the screen.
_Avoid_: Opponent ship, enemy

### Words

**Word bullet**:
A word fired by the enemy ship that travels toward the player, growing and moving down as it approaches. Typing it destroys it; letting it arrive costs a life.
_Avoid_: Bullet word, enemy word, attacking word

**Flight**:
How far a Word bullet has travelled, from leaving the Enemy ship (0) to reaching the Cockpit (1).
_Avoid_: Approach, progress, distance

**Attack word**:
The word the player types to fire at the opponent, shown in red in the Cockpit. Firing it creates a Shot.
_Avoid_: Attacking word, ammo

**Shot**:
An Attack word the player has fired. In the opponent's game it flies as a Word bullet; in the player's game it shows on the Radar until it hits the Enemy ship or the opponent destroys it.
_Avoid_: Blip, outgoing bullet

**Radar**:
The Cockpit screen showing the player's Shots flying toward the Enemy ship.
_Avoid_: Scanner, minimap

**Target**:
A Word bullet whose word starts with the Typed word; its matched letters are highlighted.
_Avoid_: Focused, selected

**Typed word**:
What the player has typed so far, before submitting it.
_Avoid_: Input, buffer, writing

**Pace**:
How fast a player is typing right now: the letters of their correct words (Word bullets destroyed plus Attack words fired) per second, over the last several seconds. A word counts once it's submitted correctly; wrong or unfinished words don't count. Each player has one; the difference between the two drives how the space around the Cockpit moves.
_Avoid_: Speed, WPM, typing rate

**Lives**:
How many word bullets the player can let through before losing; starts at 3.

### Power-ups

**Power-up**:
A one-use advantage in an online Match or in Practice with power-ups, won by typing a Glowing word and used with Tab. There are 13: light, medium or strong.
_Avoid_: Item, perk, ability, bonus

**Glowing word**:
A Word bullet that glows; typing it before it lands destroys it and wins a Power-up.
_Avoid_: Golden word, special word, bonus word

**Held power-up**:
A Power-up the player has won and not used yet, shown as an icon. A player holds up to two; Tab uses the oldest, and one won while holding two is dropped.
_Avoid_: Slot, inventory, stored power-up

**Loaded**:
A Power-up that was used and is waiting on the Attack word: it goes out with the next Shot. Rocket, Shell and Triple shot do this, one at a time.
_Avoid_: Armed, charged, active

**Standing**:
How a player is doing against the opponent right now: ahead, even or behind. Lives decide; with the same Lives, more Word bullets to defend against is behind; with as many, a clearly lower Pace. It sets how often words glow and which Power-ups are likely.
_Avoid_: Rank, position, score

**Rescue**:
Winning a Power-up while behind and with several more Word bullets still flying: it is most likely a Big Bang or a Freeze, and goes first in line.
_Avoid_: Comeback, catch-up, rubber band

**Rocket**:
Power-up (light): the player's next Shot flies faster.
_Avoid_: Turbo shot

**Scramble**:
Power-up (light): shuffles the letters of the Word bullets flying at the opponent, who types them as shown.
_Avoid_: Scramble bomb, shuffle

**Screen flip**:
Power-up (light): turns the opponent's view upside down for some seconds.
_Avoid_: Rotation, mirror

**Ink**:
Power-up (medium): covers the opponent's view of their Word bullets for some seconds.
_Avoid_: Splat, blot

**Hack**:
Power-up (medium): hides the opponent's Attack word for some seconds.
_Avoid_: Jam, glitch

**Shell**:
Power-up (medium): the player's next Shot must be typed twice.
_Avoid_: Armor, banana peel

**Shield**:
Power-up (medium): stops the next Word bullet that reaches the player, so it costs no Life.
_Avoid_: Bubble, bounce

**Return**:
Power-up (medium): sends the nearest Word bullet back to the opponent.
_Avoid_: Reflect, bounce

**Freeze**:
Power-up (strong): stops the Word bullets flying at the player for some seconds; they can still be typed.
_Avoid_: Ice, pause

**Triple shot**:
Power-up (strong): the player's next Shot flies as three Word bullets with the same word. One of the three glows for the opponent.
_Avoid_: Triple, volley

**Giant word**:
Power-up (strong): sends one long, slow Word bullet that costs two Lives if it lands.
_Avoid_: Meteor, boss word

**Big Bang**:
Power-up (strong): sends the three nearest Word bullets back to the opponent and destroys the rest.
_Avoid_: Comeback rocket, shockwave

**Extra Life**:
Power-up (strong): gives one Life back. Won only on the last Life, once per player per Match.
_Avoid_: Repair, heal

### Matches

**Match**:
One game between two players, from the end of the Countdown until it ends: one player wins, or it ends in Peace.
_Avoid_: Duel, game, round

**Practice**:
Playing without another person. There are two kinds: Classic and With power-ups. It can run while Matchmaking (or a Private match's wait) stays open; an opponent arriving ends it at once.
_Avoid_: Single player, training, offline mode

**Classic**:
Practice alone: Word bullets come from the game and get harder until the Lives run out; there's no Attack word and no opponent.
_Avoid_: Endless, solo, normal mode

**With power-ups**:
Practice by the rules of a Match, Power-ups included, against the Computer. It is won or lost, but is not a Match.
_Avoid_: Bot match, versus AI

**Computer**:
The opponent in Practice with power-ups, played by the game; it begins at twice the player's average speed, and gets faster or slower with their wins and losses.
_Avoid_: AI, CPU, machine

**Public match**:
A Match against a random opponent found by Matchmaking.
_Avoid_: Online match, ranked match, quick match

**Private match**:
A Match against a specific person, joined through an Invite link.
_Avoid_: Custom match, friend match, room

**Invite link**:
The link a player shares so one other person can join their Private match.
_Avoid_: Room code, share link

**Matchmaking**:
Looking for a random opponent for a Public match.
_Avoid_: Queue, lobby, search

**Countdown**:
The 5-second freeze once both players are connected; nobody can act until it ends and the Match starts.
_Avoid_: Warmup, ready check

**Rematch**:
A new Match between the same two players, proposed by one and accepted by the other after a Match ends.
_Avoid_: Revenge, replay

**Idle**:
A player who hasn't pressed a key for a while during a Match.
_Avoid_: AFK, inactive

**Peace**:
A Match that ends with no winner because both players stayed Idle too long.
_Avoid_: Draw, tie, stalemate

**Resting**:
Online play switched off because this month's budget is used up; Practice still works and Matches already running finish normally.
_Avoid_: Offline, down, maintenance

### Sound

**Effects**:
The one-off sounds of game moments: typing, Word bullets, Shots, Lives, endings, screens. Have their own volume.
_Avoid_: SFX, sound effects

**Music**:
The piece that plays under everything, on every screen; in a Match it follows the Intensity. Has its own volume.
_Avoid_: Soundtrack, BGM

**Key clicks**:
The Effects for typing a letter that still matches and for Backspace; they can be switched off. A letter that matches nothing and a wrong submit have their own Effects, which always play.
_Avoid_: Keystrokes, typing sounds

**Intensity**:
How heated the Match Music is right now: mostly how close Word bullets are and Lives lost, plus both players' Pace and how long the Match has run. Rises fast, calms slowly.
_Avoid_: Energy, heat, level

**Mute**:
Silencing all sound at once without changing the volumes (M on any screen but the Match).
_Avoid_: Sound off, silence

**Sound settings**:
The panel on the menu (O) to set the master, Effects and Music volumes and switch Key clicks.
_Avoid_: Audio options, volume menu

**Sound prompt**:
The "Sound on?" question before the menu when the browser holds the sound until a key press; answering no turns Mute on.
_Avoid_: Autoplay screen, audio gate
