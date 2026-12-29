import { beforeAll, describe, expect, test } from 'vitest';
import { loadWordList, type WordList } from '../../../words/wordLists';
import { Bot } from '../../Bot';
import { Arena, type Side } from '../../Arena';
import { POWER_UPS } from '../../registry';
import { AGAIN_SECONDS, ATTACK_ROW, roomAbove, shapeFor, shellLook, TYPED_ROW } from './look';
import { shellCells } from './shape';
import shell from './index';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const setup = (powerUps = [shell]) => new Arena({ list, powerUps, random: seeded() });
const run = (arena: Arena, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 20); i++) arena.update(0.05);
};
/** `by` uses Shell and types their Attack word; returns the word now flying at the other side. */
const fireShell = (arena: Arena, by: Side) => {
  arena.use(by, 'shell');
  arena.submit(by, by.attackWord);
  return arena.other(by).bullets.at(-1)!;
};
const armored = { power: 'shell' as const, data: { shell: 'on' } };

describe('rules', () => {
  test('the first typing cracks the shell, the second destroys the word', () => {
    const arena = setup();
    const b = fireShell(arena, arena.foe);
    expect(b.data.shell).toBe('on');
    arena.drain();
    arena.submit(arena.me, b.word);
    expect(arena.me.bullets).toEqual([b]);
    expect(b.data.shell).toBe('cracked');
    expect(arena.drain().events.map((e) => e.type)).toEqual(['absorbed']);
    expect(arena.me.stats.destroyed).toBe(0);
    arena.submit(arena.me, b.word);
    expect(arena.me.bullets).toEqual([]);
    expect(arena.me.stats.destroyed).toBe(1);
    expect(arena.me.lives).toBe(3);
  });

  test('a wrong word leaves the shell on', () => {
    const arena = setup();
    const b = fireShell(arena, arena.foe);
    arena.submit(arena.me, `${b.word}x`);
    expect(b.data.shell).toBe('on');
  });

  test('only one Shot gets it, and it never glows', () => {
    const arena = setup();
    arena.glowBoost = 100;
    expect(fireShell(arena, arena.me).glow).toBe(false);
    expect(arena.me.loaded).toBeNull();
    arena.submit(arena.me, arena.me.attackWord);
    const plain = arena.foe.bullets.at(-1)!;
    expect(plain.data.shell).toBeUndefined();
    arena.submit(arena.foe, plain.word);
    expect(arena.foe.bullets).not.toContain(plain);
  });

  test.each(['on', 'cracked'])('landing with the shell %s costs one Life', (state) => {
    const arena = setup();
    const b = fireShell(arena, arena.foe);
    if (state === 'cracked') arena.submit(arena.me, b.word);
    run(arena, b.flightSeconds + 1);
    expect(arena.me.lives).toBe(2);
    expect(arena.me.bullets).toEqual([]);
  });

  test('another power-up destroys the word directly, shell or not', () => {
    const arena = setup();
    const b = fireShell(arena, arena.foe);
    arena.destroy(arena.me, b, 'bigbang');
    expect(arena.me.bullets).toEqual([]);
    expect(arena.drain().events.some((e) => e.type === 'absorbed')).toBe(false);
  });

  test('two shelled words with the same text: the nearest is finished before the other is touched', () => {
    const arena = setup();
    const near = arena.sendBullet(arena.me, { word: 'planet', flight: 0.5, ...armored, data: { shell: 'on' } });
    const far = arena.sendBullet(arena.me, { word: 'planet', flight: 0.1, ...armored, data: { shell: 'on' } });
    arena.submit(arena.me, 'planet');
    expect([near.data.shell, far.data.shell]).toEqual(['cracked', 'on']);
    arena.submit(arena.me, 'planet');
    expect(arena.me.bullets).toEqual([far]);
    expect(far.data.shell).toBe('on');
    arena.submit(arena.me, 'planet');
    arena.submit(arena.me, 'planet');
    expect(arena.me.bullets).toEqual([]);
  });

  test('modifyShot keeps what the shots already had and gives each its own mark', () => {
    const arena = setup();
    const [a, b] = shell.modifyShot!([{ word: 'a', lives: 2, data: { x: 1 } }, { word: 'b' }], arena.me, arena.foe, arena);
    expect(a).toMatchObject({ word: 'a', lives: 2, data: { x: 1, shell: 'on' } });
    expect(a.data).not.toBe(b.data);
  });
});

describe('look', () => {
  test('armored: a shell; cracked: the effect, then nothing; other words: nothing', () => {
    const arena = setup();
    const b = fireShell(arena, arena.foe);
    expect(shellLook(b, arena.me, arena, 0)?.decor?.key).toContain('on');
    arena.submit(arena.me, b.word);
    expect(shellLook(b, arena.me, arena, 0)?.decor?.key).toContain('crack');
    run(arena, AGAIN_SECONDS + 0.1);
    expect(shellLook(b, arena.me, arena, 0)).toBeNull();
    expect(shellLook(arena.sendBullet(arena.me, { word: 'river' }), arena.me, arena, 0)).toBeNull();
  });

  test('typing it loosens the shell of the word that will be hit, not of its twin', () => {
    const arena = setup();
    const near = arena.sendBullet(arena.me, { word: 'planet', flight: 0.5, power: 'shell', data: { shell: 'on' } });
    const far = arena.sendBullet(arena.me, { word: 'planet', flight: 0.1, power: 'shell', data: { shell: 'on' } });
    const key = (b: typeof near) => shellLook(b, arena.me, arena, 0)!.decor!.key;
    const before = [key(near), key(far)];
    arena.type(arena.me, 'pla');
    expect(key(near)).not.toBe(before[0]);
    expect(key(far)).toBe(before[1]);
  });

  test('"AGAIN!" goes over the word when a nearer one would hide it, and near the Cockpit', () => {
    const over = (flight: number, ...others: number[]) => {
      const arena = setup();
      const b = arena.sendBullet(arena.me, { word: 'planet', flight, ...armored, data: { shell: 'on' } });
      for (const f of others) arena.sendBullet(arena.me, { word: 'river', flight: f });
      shell.absorb!(b, arena.me, arena);
      return shellLook(b, arena.me, arena, 0)!.decor!.key.endsWith('true');
    };
    expect([over(0.4), over(0.4, 0.9), over(0.4, 0.3)]).toEqual([false, false, false]);
    expect([over(0.4, 0.5), over(0.75)]).toEqual([true, true]);
    expect(over(0.4, 0.5, 0.3)).toBe(false); // words on both sides: its usual place
  });

  test('a word sent back after it was cracked shows nothing of the old crack', () => {
    const arena = setup();
    const b = fireShell(arena, arena.foe);
    arena.submit(arena.me, b.word);
    const returned = arena.sendBack(arena.me, b)!;
    expect(returned.data.shell).toBe('cracked');
    expect(shellLook(returned, arena.foe, arena, 0)).toBeNull();
  });

  test('the shell leaves the word and its bar clear', () => {
    for (const letters of [1, 5, 14]) {
      const w = letters * 0.6;
      const cells = shellCells(shapeFor(w));
      expect(cells.length).toBeGreaterThan(40);
      for (const c of cells) expect(Math.abs(c.x) < w / 2 && Math.abs(c.y) < 0.72).toBe(false);
    }
  });
});

test('the shell never reaches the Typed word, not even when it lands', () => {
  for (const flight of [0, 0.5, 0.9, 1]) expect(shapeFor(3).B + 0.3).toBeLessThan(roomAbove(TYPED_ROW, flight));
});

test('the computer cracks it, then types it again', () => {
  const arena = setup();
  const bot = new Bot(arena, arena.foe, { wpm: 60, mistakes: 0, usesPowerUps: false }, [shell]);
  const b = fireShell(arena, arena.me);
  const seen: string[] = [];
  for (let i = 0; i < 400 && arena.foe.bullets.includes(b); i++) {
    bot.update(0.05);
    arena.update(0.05);
    for (const e of arena.drain().events) if ('bullet' in e && e.bullet === b) seen.push(e.type);
  }
  expect(seen.filter((t) => t !== 'fired')).toEqual(['absorbed', 'destroyed']);
  expect(arena.foe.lives).toBe(3);
});

test('it is in the registry', () => expect(POWER_UPS).toContain(shell));

describe('sounds', () => {
  test.each(Object.entries(shell.sounds))('%s: finite, not silent, short', (_name, def) => {
    const out = def.render();
    const all = (Array.isArray(out) ? out : [out]) as Float32Array[];
    for (const s of all) {
      expect(s.every(Number.isFinite)).toBe(true);
      const peak = s.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      expect(peak).toBeGreaterThan(0.1);
      expect(peak).toBeLessThan(1);
      expect(s.length / 44100).toBeLessThan(1);
    }
  });
});
