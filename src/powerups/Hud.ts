import type { PaletteColor } from '../render/AsciiRenderer';
import { ICONS } from './icons';
import type { ArenaEvent, PowerUp, PowerUpId, ViewFrame } from './types';

const BANNER_SECONDS = 2.2;
const FULL_SECONDS = 2;
const WON_SECONDS = 1.6;
/** The "PRESS TAB" hint goes away once the player has used this many. */
const TAUGHT_AFTER = 3;
/**
 * Where the held ones are: on the right at eye level, under the enemy's banner. The words fan out from the middle and
 * only reach the sides much lower, so nothing flies over them there. The one Tab uses next is big; the other waits small
 * beside it. Centers and height, in grid cells.
 */
const PLACES = [
  { col: 101, row: 19.1, height: 6.3 },
  { col: 112.6, row: 20.3, height: 3.9 },
];
/** The "PRESS TAB" line, under the big one. */
const HINT_ROW = 22.9;

/**
 * The banners, from top to bottom: under the notes in the top corners during Practice (`practiceOverlay`, to row 3), with
 * room for the picture's glow, and over the held ones.
 */
const BANNER = { icon: 6.6, height: 3.9, who: 8.9, title: 9.9, blurb: 12.4 };

/** A new one shows up here, big, and flies to its place. */
const SPAWN = { col: 64, row: 27.5, height: 6, hold: 0.25 };

/** One held power-up's icon, on its way to its place or there. */
interface Held { id: PowerUpId; col: number; row: number; height: number; age: number }
/** "INK - COVERS THEIR SCREEN": what was just used. */
interface Banner { id: PowerUpId; title: string; blurb: string; mine: boolean; color: PaletteColor; age: number }

/** The held power-ups, the banner both players see when one is used, and the "PRESS TAB" / "TYPE IT" messages. */
export class Hud {
  private banners: Banner[] = [];
  private full = 0;
  private won = 0;
  private held: Held[] = [];

  on(e: ArenaEvent, v: ViewFrame) {
    if (e.type === 'used') {
      const p = v.arena.powerUp(e.id);
      this.banners.push({ id: e.id, title: p.name, blurb: e.side === v.me ? p.blurb : p.warning, mine: e.side === v.me, color: p.color, age: 0 });
      if (this.banners.length > 2) this.banners.shift();
    }
    if (e.type === 'dropped' && e.side === v.me) this.full = FULL_SECONDS;
    if (e.type === 'won' && e.side === v.me) this.won = WON_SECONDS;
  }

  /** `banners` off: the scene is hidden. `held` off: the Match is over, there is nothing left to use. */
  draw(v: ViewFrame, show: { banners: boolean; held: boolean; loaded: boolean }) {
    this.full = Math.max(0, this.full - v.dt);
    this.won = Math.max(0, this.won - v.dt);
    if (show.banners) this.drawBanners(v);
    if (show.held) {
      this.drawSlots(v);
    }
    if (show.loaded) this.drawLoaded(v);
  }

  /** Both players see what was used, by whom and what it does: left = mine, right = the opponent's. */
  private drawBanners(v: ViewFrame) {
    for (const b of this.banners) b.age += v.dt;
    this.banners = this.banners.filter((b) => b.age < BANNER_SECONDS);
    for (const mine of [true, false]) {
      const b = this.banners.filter((x) => x.mine === mine).at(-1);
      if (!b) continue;
      const slide = Math.max(0, 1 - b.age / 0.15) * 20;
      const col = mine ? 24 - slide : 104 + slide;
      const blink = b.age < 0.5 && Math.floor(b.age * 16) % 2 === 1;
      v.front.picture(col, BANNER.icon, ICONS[b.id], BANNER.height);
      v.front.center(BANNER.who, mine ? 'YOU USED' : 'ENEMY USED', 'dim', { col, back: true });
      v.front.center(BANNER.title, b.title, blink ? 'fg' : b.color, { col, scale: 2.2, back: true });
      v.front.center(BANNER.blurb, b.blurb, 'fg', { col, back: true });
    }
  }

  /** Icons, never words, so they can't be taken for something to type. */
  private drawSlots(v: ViewFrame) {
    // Same icons as last frame where possible, so each one glides to its new place when another is used.
    const old = [...this.held];
    this.held = v.me.slots.map((id) => {
      const at = old.findIndex((h) => h.id === id);
      return at >= 0 ? old.splice(at, 1)[0] : { id, col: SPAWN.col, row: SPAWN.row, height: SPAWN.height, age: 0 };
    });
    const alert = this.full > 0;
    // Ink covers the sky, this corner too: what I hold stays readable on top of it.
    const inked = v.me.effects.has('ink');
    const lit = Math.floor(v.t * (alert ? 8 : 4)) % 2 === 0;
    this.held.forEach((h, i) => {
      h.age += v.dt;
      const to = PLACES[i];
      if (h.age > SPAWN.hold) {
        const k = 1 - Math.exp(-v.dt * 11);
        h.col += (to.col - h.col) * k;
        h.row += (to.row - h.row) * k;
        h.height += (to.height - h.height) * k;
      }
      const height = h.height * (alert ? 1.04 + 0.08 * Math.sin(v.t * 18) : i === 0 ? 1 + 0.03 * Math.sin(v.t * 4) : 1);
      // It never blinks: this is when the player must see what it is.
      const flying = Math.abs(h.col - to.col) > 3;
      // On its way it passes over the words; in its place it is under them.
      (flying || inked ? v.front : v.text).picture(h.col, h.row, ICONS[h.id], height);
    });
    if (this.held.length === 0) return;
    const [first] = PLACES;
    const say = (s: string, scale: number, color: PaletteColor) => {
      const col = first.col - (s.length * scale) / 2;
      if (inked) v.front.write(col, HINT_ROW, s, color, { scale, back: true });
      else v.text.writeScaled(col, HINT_ROW, s, scale, color);
    };
    if (alert) say('FULL! PRESS TAB', 1.4, lit ? 'yellow' : 'fg');
    else if (this.won > 0 || v.me.timesUsed < TAUGHT_AFTER) say('PRESS TAB', 1.3, lit ? 'yellow' : 'fg');
    else say('TAB', 1, 'dim');
  }

  /** The Attack word is loaded: make it impossible to miss. The power-up decorates it itself (`drawLoaded`). */
  private drawLoaded(v: ViewFrame) {
    const { loaded, waiting } = v.me;
    if (!loaded) return;
    const r = v.attackRect;
    const s = 'TYPE IT TO FIRE!';
    // What waits for the Attack word after this one: its icon, dim, at the side.
    if (waiting.length > 0) v.text.picture(91, 31, ICONS[waiting[0]], 2.9, 0.5);
    v.text.write(Math.round(r.col + r.width / 2 - s.length / 2), Math.floor(r.row - 0.8), s, Math.floor(v.t * 5) % 2 === 0 ? 'yellow' : 'fg');
  }
}
