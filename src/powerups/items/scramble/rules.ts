// SCRAMBLE, the rules: a bomb takes a moment to cross, then shuffles the words flying at its target. Online the browser of
// the player who has to type them shuffles, and tells the other one the result (`tells`, `heard`): until then the bomb
// there just hangs in front of the Enemy ship.
import { matchPrefix } from '../../../utils/matchPrefix';
import type { Arena, Side } from '../../Arena';
import type { Bullet, PowerUp } from '../../types';

/** From Tab to the burst. */
export const BOMB_SECONDS = 0.7;
/** Online: the opponent's browser never said what the bomb did. After this long it is given up. */
const LOST_SECONDS = 5;
/** Nonsense is typed letter by letter, not as a word. */
const BOT_SLOWDOWN = 1.75;
/** The computer doesn't waste it on a word about to land. */
const WORTH_SECONDS = 2;
const TRIES = 24;

export interface Bomb {
  /** Seconds until it gets there; below 0: how long ago it did. */
  left: number;
  /** It got there and found no words: the next one sets it off. */
  waiting: boolean;
}

/** On a shuffled word (`bullet.data.scramble`). */
export interface Scramble {
  original: string;
  /** For each letter of the word now, where it was before this shuffle: the view moves the letters along it. */
  order: number[];
  /** `arena.time` of the burst. */
  at: number;
}

/** What happened to one word. */
export interface Shuffled {
  id: string;
  from: string;
  to: string;
  order: number[];
}

/** The 'burst' fx event's data. `waited`: a new word set it off. */
export type BurstData = { words: Shuffled[]; waited: boolean };

const bombs = new WeakMap<Side, Bomb[]>();

/** The bombs flying at a side or waiting there. */
export const bombsAt = (side: Side): readonly Bomb[] => bombs.get(side) ?? [];

const remove = (side: Side, bomb: Bomb | undefined) => bombs.set(side, bombsAt(side).filter((b) => b !== bomb));

export const scrambleOf = (b: Bullet) => (b.data.scramble as Scramble | undefined) ?? null;

/**
 * The letters of `word` in another order, as mixed up as possible, or null if there is no other order. `avoid`: words it
 * shouldn't become, unless that is all that is left.
 */
export function shuffleWord(word: string, avoid: readonly string[], random: () => number): { word: string; order: number[] } | null {
  const letters = [...word.normalize('NFC')];
  const same = letters.join('');
  if (new Set(letters).size < 2) return null;
  const spell = (order: number[]) => order.map((i) => letters[i]).join('');
  const start = letters.map((_, i) => i);
  const orders: number[][] = [];
  for (let n = 0; n < TRIES; n++) {
    const order = [...start];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.min(i, Math.floor(random() * (i + 1)));
      [order[i], order[j]] = [order[j], order[i]];
    }
    orders.push(order);
  }
  // Unlucky dice: every swap of two different letters is another word for sure.
  for (let i = 0; i < letters.length; i++)
    for (let j = i + 1; j < letters.length; j++) {
      if (letters[i] === letters[j]) continue;
      const order = [...start];
      [order[i], order[j]] = [j, i];
      orders.push(order);
    }
  const others = orders.filter((o) => spell(o) !== same);
  const free = others.filter((o) => !avoid.includes(spell(o)));
  const moved = (o: number[]) => o.filter((from, i) => letters[from] !== letters[i]).length;
  const best = (free.length > 0 ? free : others).reduce((a, b) => (moved(b) > moved(a) ? b : a));
  return { word: spell(best), order: best };
}

/** Give a word its new letters. */
function apply(b: Bullet, { from, to, order }: Shuffled, arena: Arena) {
  const original = scrambleOf(b)?.original ?? from;
  b.word = to;
  b.power ??= 'scramble';
  b.data.scramble = { original, order, at: arena.time } satisfies Scramble;
}

/** Shuffle one word flying at `side`. Null: it has no other order. */
function shuffleBullet(b: Bullet, side: Side, arena: Arena): Shuffled | null {
  const from = b.word.normalize('NFC');
  const original = scrambleOf(b)?.original ?? from;
  const taken = [side.attackWord, ...side.bullets.filter((x) => x !== b).map((x) => x.word)].map((w) => w.normalize('NFC'));
  const s = shuffleWord(from, [original, ...taken], arena.random);
  // The second bomb on a word like "no": the only other order is the real word. Leave it shuffled.
  if (!s || s.word === original) return null;
  const shuffled = { id: b.id, from, to: s.word, order: s.order };
  apply(b, shuffled, arena);
  return shuffled;
}

/** False: none of `targets` could be shuffled, the bomb is still there. */
function burst(arena: Arena, side: Side, bomb: Bomb, targets: Bullet[]) {
  const words = targets.map((b) => shuffleBullet(b, side, arena)).filter((s) => s !== null);
  if (words.length === 0) return false;
  remove(side, bomb);
  // They were in the middle of a word that changed: start clean. Half an Attack word is still good, so it stays.
  const { typed } = side;
  if (!bomb.waiting && typed !== '' && (words.some((w) => matchPrefix(typed, w.from) > 0) || matchPrefix(typed, side.attackWord) === 0)) arena.type(side, '');
  arena.fx('scramble', 'burst', side, { words, waited: bomb.waiting } satisfies BurstData);
  return true;
}

/** One shuffled word from the opponent's browser, if it fits a word I really have flying at them; else null. */
function checked(data: unknown, side: Side, arena: Arena): Shuffled | null {
  const { id, from, to, order } = (data ?? {}) as Partial<Record<keyof Shuffled, unknown>>;
  if (typeof id !== 'string' || typeof from !== 'string' || typeof to !== 'string' || !Array.isArray(order)) return null;
  if (arena.word(side, id)?.word.normalize('NFC') !== from) return null;
  const letters = [...from];
  const isOrder = order.length === letters.length && [...order].sort((a, b) => a - b).every((x, i) => x === i);
  return isOrder && order.map((i) => letters[i]).join('') === to ? { id, from, to, order } : null;
}

export const rules = {
  use(_me, foe) {
    bombs.set(foe, [...bombsAt(foe), { left: BOMB_SECONDS, waiting: false }]);
  },

  update(dt, arena) {
    for (const side of [arena.me, arena.foe])
      for (const bomb of bombsAt(side)) {
        bomb.left -= dt;
        if (bomb.waiting || bomb.left > 0) continue;
        if (!arena.owns(side)) {
          if (bomb.left < -LOST_SECONDS) remove(side, bomb);
        } else if (!burst(arena, side, bomb, side.bullets)) {
          bomb.waiting = true;
          arena.fx('scramble', 'wait', side);
        }
      }
  },

  arrivedInSky(bullet, side, arena) {
    const bomb = bombsAt(side).find((b) => b.waiting);
    if (bomb) burst(arena, side, bomb, [bullet]);
  },

  tells: ['burst', 'wait'],

  heard(name, data, side, arena) {
    if (name === 'wait') {
      const bomb = bombsAt(side).find((b) => !b.waiting);
      if (!bomb) return null;
      bomb.waiting = true;
      bomb.left = 0;
      return {};
    }
    const { words, waited } = (data ?? {}) as Partial<Record<keyof BurstData, unknown>>;
    if (name !== 'burst' || !Array.isArray(words)) return null;
    const good: Shuffled[] = [];
    for (const w of words.slice(0, side.bullets.length)) {
      const s = checked(w, side, arena);
      if (!s) continue;
      apply(arena.word(side, s.id)!, s, arena);
      good.push(s);
    }
    if (good.length === 0) return null;
    remove(side, bombsAt(side).find((b) => b.waiting === (waited === true)));
    return { words: good, waited: waited === true } satisfies BurstData;
  },

  botSlowdown: (_bot, task) => (task.kind === 'defend' && scrambleOf(task.bullet) ? BOT_SLOWDOWN : 1),

  botWants: (_bot, foe, arena) => foe.bullets.some((b) => arena.timeLeft(foe, b) > WORTH_SECONDS),
} satisfies Partial<PowerUp>;
