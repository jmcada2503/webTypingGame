import { beforeAll, describe, expect, test } from 'vitest';
import { loadWordList, type WordList } from '../../../words/wordLists';
import { Arena, type Side } from '../../Arena';
import freeze from './index';
import { FREEZE, iceAge } from './rules';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const setup = () => new Arena({ list, powerUps: [freeze], random: () => 0.5 });
const run = (d: Arena, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 20); i++) d.update(0.05);
};
const wants = (d: Arena, s: Side) => freeze.botWants!(s, d.other(s), d);

describe('Freeze', () => {
  test('every word flying at me stops for 5 s, then goes on from where it was', () => {
    const d = setup();
    const near = d.sendBullet(d.me, { word: 'planet', flight: 0.9, flightSeconds: 10 });
    const far = d.sendBullet(d.me, { word: 'river', flight: 0.3, flightSeconds: 10 });
    d.use(d.me, 'freeze');
    run(d, FREEZE.seconds - 0.2);
    expect([near.flight, far.flight]).toEqual([0.9, 0.3]);
    run(d, 0.7);
    expect(near.flight).toBeGreaterThan(0.93);
    expect(far.flight).toBeGreaterThan(0.33);
    run(d, 1);
    expect(d.me.lives).toBe(2);
  });

  test('the words flying at the other player keep flying, whoever used it', () => {
    for (const name of ['me', 'foe'] as const) {
      const d = setup();
      const mine = d.sendBullet(d[name], { word: 'planet', flight: 0.3 });
      const theirs = d.sendBullet(d.other(d[name]), { word: 'river', flight: 0.3 });
      d.use(d[name], 'freeze');
      run(d, 1);
      expect(mine.flight).toBe(0.3);
      expect(theirs.flight).toBeGreaterThan(0.3);
    }
  });

  test('a frozen word can be typed, and a glowing one still gives its power-up', () => {
    const d = setup();
    d.sendBullet(d.me, { word: 'planet', flight: 0.5, glow: true });
    d.use(d.me, 'freeze');
    run(d, 1);
    d.submit(d.me, 'planet');
    expect(d.me.bullets).toEqual([]);
    expect(d.me.slots).toEqual(['freeze']);
  });

  test('a word that comes meanwhile leaves the ship first, then freezes too', () => {
    const d = setup();
    d.use(d.me, 'freeze');
    const late = d.sendBullet(d.me, { word: 'planet', flightSeconds: 10 });
    run(d, 0.5);
    expect(late.flight).toBeGreaterThan(0.03);
    expect(iceAge(late, d.me, d)).toBeNull();
    run(d, 3);
    expect(late.flight).toBeGreaterThanOrEqual(FREEZE.from);
    expect(late.flight).toBeLessThan(FREEZE.from + 0.02);
    expect(iceAge(late, d.me, d)).toBeGreaterThan(0);
  });

  test('used again while frozen: the time starts over, it does not add up', () => {
    const d = setup();
    const b = d.sendBullet(d.me, { word: 'planet', flight: 0.5 });
    d.use(d.me, 'freeze');
    run(d, 3);
    d.use(d.me, 'freeze');
    expect(d.me.effects.get('freeze')!.left).toBe(FREEZE.seconds);
    run(d, FREEZE.seconds - 0.2);
    expect(b.flight).toBe(0.5);
    run(d, 0.5);
    expect(b.flight).toBeGreaterThan(0.5);
  });

  test('it ends once and leaves nothing behind', () => {
    const d = setup();
    const b = d.sendBullet(d.me, { word: 'planet', flight: 0.2 });
    d.use(d.me, 'freeze');
    run(d, FREEZE.seconds + 0.2);
    expect(d.drain().events.filter((e) => e.type === 'effectEnded')).toHaveLength(1);
    expect(d.me.effects.size).toBe(0);
    expect(b.data).toEqual({});
    expect(iceAge(b, d.me, d)).toBeNull();
    expect(d.rate(d.me, b)).toBe(1);
  });

  test('with no words flying it does no harm', () => {
    const d = setup();
    d.use(d.me, 'freeze');
    run(d, FREEZE.seconds + 1);
    expect(d.me.effects.size).toBe(0);
    expect(d.me.lives).toBe(3);
  });

  test('the computer uses it only with two words flying at it, or one about to land, and not while frozen', () => {
    const d = setup();
    expect(wants(d, d.foe)).toBe(false);
    const b = d.sendBullet(d.foe, { word: 'planet', flight: 0.2 });
    expect(wants(d, d.foe)).toBe(false);
    b.flight = 0.9;
    expect(wants(d, d.foe)).toBe(true);
    b.flight = 0.2;
    d.sendBullet(d.foe, { word: 'river', flight: 0.1 });
    expect(wants(d, d.foe)).toBe(true);
    d.use(d.foe, 'freeze');
    expect(wants(d, d.foe)).toBe(false);
  });
});

test.each(Object.entries(freeze.sounds))('the sound "%s" is short, finite and not silent', (_name, def) => {
  const s = def.render() as Float32Array;
  expect(s.every(Number.isFinite)).toBe(true);
  const peak = s.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  expect(peak).toBeGreaterThan(0.05);
  expect(peak).toBeLessThan(1);
  expect(s.length / 44100).toBeLessThan(1.1);
});
