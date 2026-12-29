// The contract every power-up implements: its rules (run without a browser), its look and its sounds.
import type { SoundDef } from '../audio/AudioEngine';
import type { PaletteColor, TextGrid } from '../render/AsciiRenderer';
import type { FrontText } from '../render/FrontText';
import type { ViewParts } from '../view/AsciiGameView';
import type { GameViewState, WordLook } from '../view/GameViewState';
import type { Arena, Side } from './Arena';

export const POWER_UP_IDS = ['rocket', 'scramble', 'flip', 'ink', 'hack', 'shell', 'shield', 'freeze', 'triple', 'giant', 'bigbang', 'extralife', 'return'] as const;
export type PowerUpId = (typeof POWER_UP_IDS)[number];
export type Strength = 'light' | 'medium' | 'strong';

/** One word flying at a side (it is a Shot of the other side, unless a power-up sent it). */
export interface Bullet {
  id: string;
  /** What must be typed. A power-up may change it in flight (Scramble bomb). */
  word: string;
  /** 0 = leaving the other ship, 1 = reaching this one. */
  flight: number;
  /** Seconds from 0 to 1 at normal speed. */
  flightSeconds: number;
  /** Typing it wins a power-up. */
  glow: boolean;
  /** Lives it takes when it lands. */
  lives: number;
  /** The power-up that made or changed this word, for its look. */
  power: PowerUpId | null;
  /**
   * Free space for the power-up (e.g. the shell: cracked or not). Online each browser has its own: only what `modifyShot`
   * sets is the same on both, because both run it.
   */
  data: Record<string, unknown>;
  warned: boolean;
}

/** What a power-up may set when it sends a word. */
export type BulletSpec = { word: string } & Partial<Omit<Bullet, 'id' | 'word' | 'warned'>>;

/** A timed effect running ON a side (e.g. Ink on the opponent, Freeze on me). */
export interface Effect {
  left: number;
  total: number;
  data: Record<string, unknown>;
}

export type ArenaEvent =
  | { type: 'fired'; side: Side; bullet: Bullet }
  /** `by`: typed by the player, or the power-up that destroyed it. */
  | { type: 'destroyed'; side: Side; bullet: Bullet; by: 'typed' | PowerUpId }
  | { type: 'arrived'; side: Side; bullet: Bullet }
  /** It reached the ship but a power-up stopped it (Shield). */
  | { type: 'blocked'; side: Side; bullet: Bullet; by: PowerUpId }
  /** Typed right, but a power-up kept it alive (Shell). */
  | { type: 'absorbed'; side: Side; bullet: Bullet; by: PowerUpId }
  | { type: 'closeWarning'; side: Side; bullet: Bullet }
  | { type: 'lifeLost'; side: Side; lives: number }
  | { type: 'lastLife'; side: Side }
  | { type: 'wrongSubmit'; side: Side }
  /** `won`: a glowing word was typed. `dropped`: same, but both slots were full. */
  | { type: 'won' | 'dropped'; side: Side; id: PowerUpId }
  /** Tab, but it can't be used yet (`canUse`): it stays in its slot, and the opponent isn't told. */
  | { type: 'notYet'; side: Side; id: PowerUpId }
  /** Tab: `side` used it. For a 'load' power-up this is when it starts waiting for the Attack word. */
  | { type: 'used'; side: Side; id: PowerUpId }
  /** A 'load' power-up left with the Attack word. */
  | { type: 'loadedShotFired'; side: Side; id: PowerUpId; bullets: Bullet[] }
  | { type: 'effectEnded'; side: Side; id: PowerUpId }
  /** A power-up's own moment, for its own view and sound: `name` is up to it. */
  | { type: 'fx'; id: PowerUpId; name: string; side: Side; data: Record<string, unknown> }
  | { type: 'over'; winner: Side };

/** Everything a power-up's view can draw with. Grid = 128 x 45 cells, (0, 0) top left. */
export interface ViewFrame {
  dt: number;
  /** Seconds since the page started: use it for looping animation. */
  t: number;
  arena: Arena;
  /** The Match is held (the opponent's signal is lost): time stands still. */
  held: boolean;
  /** The player looking at this screen, and the opponent (the Enemy ship). */
  me: Side;
  foe: Side;
  /** This frame's snapshot. `before()` may change it (e.g. hide the Attack word). */
  state: GameViewState;
  /** Grid text UNDER the flying words. */
  text: TextGrid;
  /** Text and cells OVER everything, the flying words included. */
  front: FrontText;
  /** The scene: camera, overlay scene, Enemy ship, Cockpit, sparks, word sprites... */
  parts: ViewParts;
  /** Where the Attack word is drawn this frame, in grid cells (it is bigger while a power-up is loaded). */
  attackRect: { col: number; row: number; width: number; height: number };
}

/** The look of one power-up on one player's screen. Created once per match. */
export interface PowerUpView {
  /** Every frame, before the scene is drawn: change `state` here. */
  before?(v: ViewFrame): void;
  /** Every frame, after the scene and Cockpit text: draw here. */
  draw?(v: ViewFrame): void;
  /** Only while this power-up is loaded on MY Attack word: decorate around `attackRect`. */
  drawLoaded?(v: ViewFrame): void;
  /** Every arena event, both sides'. Compare `event.side` with `v.me` to know whose it is. */
  on?(event: ArenaEvent, v: ViewFrame): void;
  dispose?(): void;
}

export interface PowerUp {
  id: PowerUpId;
  /** On the slot and the banner, upper case, at most 12 characters. */
  name: string;
  /** One line under the banner for the player who used it, at most 40 characters: what it does. */
  blurb: string;
  /** The same for the other player, from their side ("YOU CAN'T SEE YOUR ATTACK WORD"). */
  warning: string;
  strength: Strength;
  /** The banner's and slot's color. */
  color: PaletteColor;
  /** 'instant': happens on Tab. 'load': changes my next Shot, waits on my Attack word. */
  kind: 'instant' | 'load';

  // ---- rules (no drawing here; must work without a browser, so tests can run it) ----
  // Online both browsers run these hooks, each on its own Arena, but a browser only decides what happens to a side it
  // owns (`arena.owns(side)`); the other side is a copy that is told what happened. A rule that picks something at random
  // or depends on the words flying must do it only for a side it owns.
  /** False: this side can't win it right now (e.g. already has a Shield). */
  canWin?(me: Side, foe: Side, arena: Arena): boolean;
  /** False: it would do nothing right now, so Tab leaves it in its slot (Return with no word flying). */
  canUse?(me: Side, foe: Side, arena: Arena): boolean;
  /**
   * 'instant': Tab was pressed. `me` is the player who used it. Online it runs in both browsers: in the opponent's,
   * `arena.owns(me)` is false and words can't be sent (the opponent's browser is told about those).
   */
  use?(me: Side, foe: Side, arena: Arena): void;
  /**
   * 'load': my Attack word was typed. Change or replace the words that fly at the opponent, at most `MAX_SHOTS`. Online it
   * runs in both browsers, so it must give the same words in both: nothing random.
   */
  modifyShot?(shots: BulletSpec[], me: Side, foe: Side, arena: Arena): BulletSpec[];
  /** What a glowing word of this power-up tends to give to the player who types it. */
  glowFavors?: PowerUpId;
  /** Every frame. */
  update?(dt: number, arena: Arena): void;
  /** Speed of a word flying at `side`: 1 normal, 0 stopped. Multiplied over all power-ups. */
  flightRate?(bullet: Bullet, side: Side, arena: Arena): number;
  /** `side` typed this word right. Return true to keep it alive (Shell's first time). */
  absorb?(bullet: Bullet, side: Side, arena: Arena): boolean;
  /** This word reached `side`. Return true to stop it (Shield): no Life is lost. */
  block?(bullet: Bullet, side: Side, arena: Arena): boolean;
  /** A word was just added to the sky of a side owned here (e.g. Scramble waiting for the next word). */
  arrivedInSky?(bullet: Bullet, side: Side, arena: Arena): void;

  /** While true, `side` can't see its Attack word (Hack): the typing sounds must not give it away. */
  hidesAttackWord?(side: Side): boolean;

  // ---- telling the other browser (online) ----
  /**
   * Names of its `fx` the other browser can't work out by itself: they are sent when they are about a side owned here,
   * and never emitted by the browser that doesn't own it. The data must be plain JSON.
   */
  tells?: readonly string[];
  /**
   * One of those arrived, about `side` (the opponent). Check the data (it can be anything), bring the copy up to date (the
   * word with that id: `arena.word(side, id)`) and return the data for the `fx` event; null ignores the message.
   */
  heard?(name: string, data: unknown, side: Side, arena: Arena): Record<string, unknown> | null;

  // ---- the computer opponent ----
  /** How much slower the computer types because of this, 1 = not at all, 3 = three times slower, Infinity = it can't. */
  botSlowdown?(bot: Side, task: { kind: 'defend'; bullet: Bullet } | { kind: 'attack' }, arena: Arena): number;
  /** Is now a good moment for the computer to use it? Default: yes. */
  botWants?(bot: Side, foe: Side, arena: Arena): boolean;

  // ---- look and sound ----
  /** The look of a word flying at me because of this power-up (merged over the normal look). */
  wordLook?(bullet: Bullet, me: Side, arena: Arena, t: number): Partial<WordLook> | null;
  view?: () => PowerUpView;
  /**
   * Its sounds, in the game's own chiptune style (see `src/audio/matchBank.ts`). `use` plays for both players when it
   * is used; play the others with `arena.sound('<id>.<name>')` or from the view with `v.arena.sound(...)`.
   */
  sounds: { use: SoundDef } & Record<string, SoundDef>;
}
