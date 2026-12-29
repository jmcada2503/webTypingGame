import { beforeAll, describe, expect, test } from 'vitest';
import { loadWordList, type WordList } from '../../../words/wordLists';
import { Bot } from '../../Bot';
import { Arena, type Side } from '../../Arena';
import { blindScreen, seeded, twoBrowsers } from '../testing';
import scramble from './index';
import { BOMB_SECONDS, bombsAt, scrambleOf, shuffleWord, type Shuffled } from './rules';

let list: WordList;
let es: WordList;
beforeAll(async () => {
  [list, es] = await Promise.all([loadWordList('en'), loadWordList('es')]);
});

const setup = (random = seeded()) => new Arena({ list, powerUps: [scramble], random });
const run = (d: Arena, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) d.update(1 / 60);
};
const letters = (w: string) => [...w].sort().join('');
const burst = (d: Arena, by: Side = d.me) => {
  d.use(by, 'scramble');
  run(d, BOMB_SECONDS + 0.05);
};
const fxNames = (d: Arena) => d.drain().events.flatMap((e) => (e.type === 'fx' ? [e.name] : []));

describe('shuffling a word', () => {
  test('always differs when it has two different letters, whatever the dice say', () => {
    const dice = [seeded(3), () => 0, () => 0.5, () => 0.999999];
    for (const word of [...list.short, ...es.short, 'no', 'aab', 'abababab', 'eel', 'zzzzzzzzzy'].filter((w) => new Set(w).size > 1))
      for (const random of dice) {
        const s = shuffleWord(word, [], random)!;
        expect(s.word).not.toBe(word);
        expect(letters(s.word)).toBe(letters(word));
      }
  });

  test('`order` says where each letter came from', () => {
    const s = shuffleWord('planet', [], seeded(5))!;
    expect(s.order.map((i) => [...'planet'][i]).join('')).toBe(s.word);
    expect([...s.order].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test('accents and ñ stay whole, even written as letter + mark', () => {
    const s = shuffleWord('ñandú'.normalize('NFD'), [], seeded(2))!;
    expect([...s.word]).toHaveLength(5);
    expect(letters(s.word)).toBe(letters('ñandú'));
  });

  test('one letter, or all the same: nothing to shuffle', () => {
    expect(shuffleWord('a', [], seeded())).toBeNull();
    expect(shuffleWord('ooo', [], seeded())).toBeNull();
  });

  test('avoids the words given, but being different from itself comes first', () => {
    for (let seed = 1; seed < 60; seed++) expect(['bca', 'cab', 'cba', 'acb']).toContain(shuffleWord('abc', ['bac'], seeded(seed))!.word);
    expect(shuffleWord('no', ['on'], seeded())!.word).toBe('on');
  });
});

describe('the bomb', () => {
  test('shuffles every word flying at them once it gets there; mine and their Attack word stay', () => {
    const d = setup();
    const mine = d.sendBullet(d.me, { word: 'silver' });
    const theirs = ['planet', 'river', 'monkey'].map((word) => d.sendBullet(d.foe, { word }));
    const attack = d.foe.attackWord;
    d.use(d.me, 'scramble');
    run(d, BOMB_SECONDS - 0.1);
    expect(theirs.map((b) => b.word)).toEqual(['planet', 'river', 'monkey']);
    run(d, 0.2);
    ['planet', 'river', 'monkey'].forEach((w, i) => {
      expect(theirs[i].word).not.toBe(w);
      expect(letters(theirs[i].word)).toBe(letters(w));
      expect(scrambleOf(theirs[i])!.original).toBe(w);
    });
    expect(mine.word).toBe('silver');
    expect(d.foe.attackWord).toBe(attack);
    expect(bombsAt(d.foe)).toEqual([]);
  });

  test('the shuffled word is the one that must be typed', () => {
    const d = setup();
    const b = d.sendBullet(d.foe, { word: 'planet' });
    burst(d);
    d.submit(d.foe, 'planet');
    expect(d.foe.stats.wrong).toBe(1);
    d.submit(d.foe, b.word);
    expect(d.foe.bullets).toEqual([]);
  });

  test('words fired after the burst are normal', () => {
    const d = setup();
    d.sendBullet(d.foe, { word: 'planet' });
    burst(d);
    expect(d.sendBullet(d.foe, { word: 'river' }).word).toBe('river');
  });

  test('no two words flying there end up the same, nor equal to the Attack word', () => {
    for (let seed = 1; seed < 200; seed++) {
      const d = setup(seeded(seed));
      d.foe.attackWord = 'tea';
      const words = ['eat', 'ate', 'aet'].map((word) => d.sendBullet(d.foe, { word }));
      burst(d);
      expect(new Set([...words.map((b) => b.word), 'tea']).size).toBe(4);
    }
  });

  test('a second bomb shuffles them again, still not the real word', () => {
    const d = setup();
    const b = d.sendBullet(d.foe, { word: 'planet' });
    burst(d);
    const once = b.word;
    burst(d);
    expect(b.word).not.toBe(once);
    expect(b.word).not.toBe('planet');
    expect(scrambleOf(b)!.original).toBe('planet');
  });

  test('keeps what another power-up put on the word', () => {
    const d = setup();
    const b = d.sendBullet(d.foe, { word: 'planet', power: 'shell', glow: true, data: { cracked: true } });
    burst(d);
    expect([b.power, b.glow, b.data.cracked]).toEqual(['shell', true, true]);
  });
});

describe('what they were typing', () => {
  const typing = (typed: string) => {
    const d = setup();
    d.foe.attackWord = 'garden';
    d.sendBullet(d.foe, { word: 'planet' });
    d.type(d.foe, typed);
    burst(d);
    return d.foe.typed;
  };
  test('half a flying word is cleared, a mistyped one too', () => {
    expect(typing('plan')).toBe('');
    expect(typing('plam')).toBe('');
  });
  test('half their Attack word is kept: it was left alone', () => {
    expect(typing('gard')).toBe('gard');
  });
});

describe('nothing flying at them', () => {
  test('it waits, takes the next word only, and leaves nothing behind', () => {
    const d = setup();
    d.sendBullet(d.me, { word: 'silver' }); // mine doesn't count
    burst(d);
    expect(bombsAt(d.foe)).toHaveLength(1);
    expect(fxNames(d)).toEqual(['wait']);
    run(d, 30);
    d.me.bullets = [];
    d.type(d.foe, 'ga');
    const first = d.sendBullet(d.foe, { word: 'planet' });
    const second = d.sendBullet(d.foe, { word: 'river' });
    expect(first.word).not.toBe('planet');
    expect(second.word).toBe('river');
    expect(d.foe.typed).toBe('ga'); // nobody could be typing a word that just left
    expect(bombsAt(d.foe)).toEqual([]);
    expect(fxNames(d)).toEqual(['burst']);
  });

  test('two waiting bombs take one word each', () => {
    const d = setup();
    d.use(d.me, 'scramble');
    burst(d);
    const words = ['planet', 'river', 'monkey'].map((word) => d.sendBullet(d.foe, { word }));
    expect(words.map((b, i) => b.word === ['planet', 'river', 'monkey'][i])).toEqual([false, false, true]);
  });

  test('a word that cannot be shuffled does not use it up', () => {
    const d = setup();
    d.sendBullet(d.foe, { word: 'aaa' });
    burst(d);
    expect(bombsAt(d.foe)).toHaveLength(1);
    expect(d.sendBullet(d.foe, { word: 'planet' }).word).not.toBe('planet');
  });

  test('a word fired while the bomb is in the air is caught', () => {
    const d = setup();
    d.use(d.me, 'scramble');
    run(d, BOMB_SECONDS / 2);
    const b = d.sendBullet(d.foe, { word: 'planet' });
    expect(b.word).toBe('planet');
    run(d, BOMB_SECONDS);
    expect(b.word).not.toBe('planet');
  });
});

describe('two browsers', () => {
  /** `a` threw the bomb at `b`. Its copy of b's sky, and the real one. */
  const bombed = (fired = 2) => {
    const net = twoBrowsers(list, [scramble]);
    const { a, b, run } = net;
    for (let i = 0; i < fired; i++) a.submit(a.me, a.me.attackWord);
    run(0.3);
    a.use(a.me, 'scramble');
    return { ...net, theirs: () => b.me.bullets.map((x) => x.word), copy: () => a.foe.bullets.map((x) => x.word) };
  };
  const bursts = (d: Arena) => d.drain().events.flatMap((e) => (e.type === 'fx' && e.name === 'burst' ? [{ side: e.side.name, ...e.data }] : []));

  test('the player who must type them shuffles; the other one learns the same words', () => {
    const { a, b, run, theirs, copy } = bombed();
    const before = theirs();
    run(BOMB_SECONDS + 0.05);
    expect(copy()).toEqual(before); // it got there, but nobody has told what it did yet
    expect(bombsAt(a.foe)).toHaveLength(1);
    run(0.5);
    expect(theirs()).not.toEqual(before);
    expect(copy()).toEqual(theirs());
    expect(bombsAt(a.foe)).toHaveLength(0);
    const [mine, told] = [bursts(b), bursts(a)];
    expect(mine).toMatchObject([{ side: 'me', waited: false }]);
    expect(told).toEqual([{ ...mine[0], side: 'foe' }]);
  });

  test('typed as shown, it is destroyed in both', () => {
    const { a, b, run } = bombed(1);
    run(1.5);
    b.submit(b.me, b.me.bullets[0].word);
    run(0.3);
    expect([b.me.bullets, a.foe.bullets]).toEqual([[], []]);
  });

  test('it waits in both, and takes the next word in both', () => {
    const { a, run, theirs, copy } = bombed(0);
    run(2);
    expect(bombsAt(a.foe)).toMatchObject([{ waiting: true }]);
    const word = a.me.attackWord;
    a.submit(a.me, word);
    run(0.5);
    expect(theirs()[0]).not.toBe(word);
    expect(copy()).toEqual(theirs());
    expect(bombsAt(a.foe)).toEqual([]);
    expect(bursts(a)).toMatchObject([{ waited: true }]);
  });

  test('the answer never comes: the bomb goes away', () => {
    const { a, run } = bombed();
    run(8, { lose: (json) => json.includes('scramble') && json.includes('fx') });
    expect(bombsAt(a.foe)).toEqual([]);
  });

  test('a false answer changes nothing', () => {
    const { a, run, copy } = bombed(1);
    run(0.2);
    const [{ id, word }] = a.foe.bullets;
    const order = [...word].map((_, i) => i).reverse();
    const good: Shuffled = { id, from: word, to: [...word].reverse().join(''), order };
    const bad: unknown[] = [
      null,
      [],
      {},
      { words: 'x' },
      { words: [] },
      { words: [null, 7, 'x', {}] },
      { words: [{ ...good, id: 'nope' }] },
      { words: [{ ...good, from: 'other' }] },
      { words: [{ ...good, to: 'insult' }] },
      { words: [{ ...good, order: order.map(() => 0) }] },
      { words: [{ ...good, order: ['map'] }] },
      { words: [{ ...good, order: [...order, 99] }] },
      { words: [{ ...good, order: null }] },
    ];
    for (const data of bad) expect(scramble.heard!('burst', data, a.foe, a)).toBeNull();
    expect(scramble.heard!('other', { words: [good] }, a.foe, a)).toBeNull();
    expect(copy()).toEqual([word]);
    expect(scramble.heard!('burst', { words: [good] }, a.foe, a)).toEqual({ words: [good], waited: false });
    expect(scramble.heard!('burst', { words: [good] }, a.foe, a)).toBeNull(); // the same again: the word isn't that any more
  });
});

describe('what I see', () => {
  test('my shuffled word: the letters jump to their places and stay a little out of line', () => {
    const d = setup();
    const b = d.sendBullet(d.me, { word: 'planet' });
    const { frame } = blindScreen(d, [scramble.view!()]);
    burst(d, d.foe);
    const look = () => frame().state.wordBullets.find((w) => w.id === b.id)!.look!.decor!;
    const n = 6;
    const far = Math.max(...Array.from({ length: n }, (_, i) => Math.abs(look().letter!(i).dx)));
    expect(far).toBeGreaterThan(1);
    run(d, 1);
    for (let i = 0; i < n; i++) {
      const { dx, up, turn } = look().letter!(i);
      expect(dx).toBeCloseTo(0);
      expect(Math.abs(up)).toBeLessThan(0.1);
      expect(Math.abs(turn)).toBeLessThan(0.15);
    }
    expect(look().key).toBe(look().key); // at rest it isn't painted again every frame
  });
});

describe('the computer', () => {
  test('types a shuffled word slower, everything else the same', () => {
    const d = setup();
    const b = d.sendBullet(d.foe, { word: 'planet' });
    const slow = () => scramble.botSlowdown!(d.foe, { kind: 'defend', bullet: b }, d);
    expect(slow()).toBe(1);
    burst(d);
    expect(slow()).toBeGreaterThanOrEqual(1.5);
    expect(slow()).toBeLessThanOrEqual(2.5);
    expect(scramble.botSlowdown!(d.foe, { kind: 'attack' }, d)).toBe(1);
  });

  test('keeps it until I have a word worth shuffling', () => {
    const d = setup();
    const wants = () => scramble.botWants!(d.foe, d.me, d);
    expect(wants()).toBe(false);
    const b = d.sendBullet(d.me, { word: 'planet' });
    expect(wants()).toBe(true);
    b.flight = 0.97;
    expect(wants()).toBe(false);
  });

  test('starts over when the word changes under its fingers, and still gets it', () => {
    const d = setup();
    const bot = new Bot(d, d.foe, { wpm: 40, mistakes: 0, usesPowerUps: false }, [scramble]);
    d.foe.attackWord = 'x';
    d.sendBullet(d.foe, { word: 'planet', glow: true });
    for (let i = 0; i < 60 * 8 && d.foe.stats.destroyed === 0; i++) {
      if (i === 90) d.use(d.me, 'scramble');
      bot.update(1 / 60);
      d.update(1 / 60);
    }
    expect(d.foe.stats).toMatchObject({ destroyed: 1, wrong: 0 });
  });
});

test('every sound can be heard', () => {
  for (const [name, def] of Object.entries(scramble.sounds)) {
    const out = [def.render()].flat() as Float32Array[];
    for (const samples of out) {
      expect(samples.every(Number.isFinite), name).toBe(true);
      const peak = samples.reduce((m, s) => Math.max(m, Math.abs(s)), 0);
      expect(peak, name).toBeGreaterThan(0.05);
      expect(peak, name).toBeLessThan(1);
    }
  }
});
