// Return on one player's screen: the word is marked and flies back, a note says which one, and mine carry a tag.
import { worldToGrid } from '../../../view/cockpit/gridProjection';
import type { ArenaEvent, PowerUpView, ViewFrame } from '../../types';

/** The word is stamped where it is, so it is clear which one; only then does it fly back (s). */
const STAMP = 0.35;
const FLY = 0.5;
const NOTE = 1.5;
/** A word that isn't on the screen (it was just fired) leaves from here. */
const NOWHERE = { col: 64, row: 16, em: 1.5 };
/** Under a word of mine that comes back. */
const TAG = '^ YOURS ^';

/** A word on its way back, from where it was. `quiet`: it reaches their ship without a flash or a sound. */
interface Back { word: string; age: number; col: number; row: number; em: number; quiet: boolean }

export class ReturnView implements PowerUpView {
  private backs: Back[] = [];
  private note: { text: string; mine: boolean; age: number } | null = null;

  on(e: ArenaEvent, v: ViewFrame) {
    if (e.type === 'notYet' && e.id === 'return' && e.side === v.me) {
      this.note = { text: 'NO WORD TO SEND BACK YET', mine: true, age: 0 };
      v.arena.sound('return.nothing');
    }
    if (e.type !== 'fx' || e.name !== 'back') return;
    const mine = e.side === v.me;
    const [id, word] = [String(e.data.id), String(e.data.word)];
    if (e.id === 'return') {
      this.note = { text: mine ? `"${word.toUpperCase()}" GOES BACK` : `THEY SENT BACK "${word.toUpperCase()}"`, mine, age: 0 };
      if (mine) this.fly(id, word, v);
      else v.arena.sound('return.incoming');
    }
    // Big Bang sends several at once: the same flight, without the stamp or the note (it says it itself).
    if (e.id === 'bigbang' && mine) this.fly(id, word, v, true);
  }

  draw(v: ViewFrame) {
    for (const b of this.backs) this.drawBack(b, v);
    this.backs = this.backs.filter((b) => b.age < STAMP + FLY);
    this.drawNote(v);
    drawTags(v);
  }

  dispose() {
    this.backs = [];
    this.note = null;
  }

  /** From here on the word is drawn here, not with the flying ones. */
  private fly(id: string, word: string, v: ViewFrame, quiet = false) {
    const { col, row, em } = v.parts.words.placeOf(id, v.parts.camera) ?? NOWHERE;
    this.backs.push({ word, age: quiet ? STAMP : 0, col, row, em, quiet });
    v.parts.words.take(id);
  }

  private drawNote(v: ViewFrame) {
    if (this.note && (this.note.age += v.dt) > NOTE) this.note = null;
    if (!this.note) return;
    const { text, mine, age } = this.note;
    const blink = age < 0.4 && Math.floor(age * 14) % 2 === 1;
    v.front.center(14, text, blink ? 'fg' : mine ? 'green' : 'red', { col: mine ? 24 : 104, scale: 1.1, back: true });
  }

  private drawBack(b: Back, v: ViewFrame) {
    b.age += v.dt;
    const ship = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
    const k = Math.min(1, Math.max(0, (b.age - STAMP) / FLY) ** 1.4);
    const em = b.em + (0.9 - b.em) * k;
    const col = b.col + (ship.col - b.col) * k;
    const row = b.row + (ship.row + 1 - b.row) * k;
    const scale = em * 1.15;
    const n = [...b.word].length;
    const left = col - (n * scale) / 2;
    v.front.write(left, row - scale / 2, b.word, 'yellow', { scale });
    if (b.age < STAMP) {
      // The stamp: brackets snap shut around it and arrows point where it is going.
      const gap = scale * (0.4 + 2.5 * Math.max(0, 1 - b.age / 0.12));
      v.front.write(left - gap - scale, row - scale / 2, '[', 'fg', { scale });
      v.front.write(left + n * scale + gap, row - scale / 2, ']', 'fg', { scale });
      const hop = Math.floor(b.age * 20) % 2;
      v.front.center(row - scale * 1.3 - hop, '^ ^ ^', 'yellow', { col, scale: Math.max(1, scale * 0.6) });
      return;
    }
    // Its trail points back at my ship.
    for (let i = 1; i <= 4; i++) v.front.center(row + scale * (0.4 + i * 0.7), '^'.repeat(5 - i), i < 3 ? 'yellow' : 'dim', { col, scale: Math.max(0.7, scale * 0.5) });
    if (b.quiet || k < 0.95) return;
    b.quiet = true;
    v.parts.enemy.flash();
    v.parts.sparks.burst(ship.col, ship.row, { count: 16, reach: 6, life: 0.4, color: 'yellow' });
    v.arena.sound('return.sent');
  }
}

/** Under a word of mine that came back, all its way: whose it was. */
function drawTags(v: ViewFrame) {
  for (const b of v.me.bullets) {
    const at = b.data.returned ? v.parts.words.placeOf(b.id, v.parts.camera) : null;
    if (!at) continue;
    const scale = Math.max(0.8, at.em * 0.4);
    v.text.writeScaled(at.col - (TAG.length * scale) / 2, at.row + at.em * 0.75, TAG, scale, Math.floor(v.t * 4) % 2 ? 'red' : 'dim');
  }
}
