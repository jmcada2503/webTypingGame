import { beforeAll, describe, expect, test } from 'vitest';
import { SCREEN_FLIP } from '../../../render/ScreenFilters';
import { loadWordList, type WordList } from '../../../words/wordLists';
import { Arena } from '../../Arena';
import { blindScreen } from '../testing';
import flip from './index';
import { FLIP, isFlipped } from './rules';
import { Turner } from './turner';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const setup = () => new Arena({ list, powerUps: [flip], random: () => 0.5 });
const run = (d: Arena, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 100); i++) d.update(0.01);
};
const turned = (d: Arena) => d.drain().events.filter((e) => e.type === 'fx' && e.name === 'turned');

describe('the rules', () => {
  test('turns the opponent once it reaches them, for about 5 s, never the one who used it', () => {
    const d = setup();
    d.use(d.me, 'flip');
    expect(isFlipped(d.foe)).toBe(false); // still flying
    run(d, FLIP.launch + 0.05);
    expect([isFlipped(d.foe), isFlipped(d.me)]).toEqual([true, false]);
    expect(turned(d)).toMatchObject([{ side: d.foe }]);
    run(d, FLIP.seconds - 0.2);
    expect(isFlipped(d.foe)).toBe(true);
    run(d, 0.3);
    expect(isFlipped(d.foe)).toBe(false);
    expect(d.foe.effects.size).toBe(0);
    expect(d.drain().events).toMatchObject([{ type: 'effectEnded', side: d.foe, id: 'flip' }]);
  });

  test('used again while flipped: the time starts over and it never turns back in between', () => {
    const d = setup();
    d.use(d.me, 'flip');
    run(d, 4);
    d.use(d.me, 'flip');
    for (let i = 0; i < 480; i++) {
      d.update(0.01);
      expect(isFlipped(d.foe)).toBe(true);
    }
    expect(turned(d).map((e) => e.type === 'fx' && e.data.again)).toEqual([false, true]);
    run(d, 1);
    expect(isFlipped(d.foe)).toBe(false);
  });

  test('used again while the first is still flying: it still lands', () => {
    const d = setup();
    d.use(d.me, 'flip');
    run(d, FLIP.launch / 2);
    d.use(d.me, 'flip');
    expect(isFlipped(d.foe)).toBe(false);
    run(d, FLIP.launch + 0.05);
    expect(isFlipped(d.foe)).toBe(true);
  });

  test('both can be flipped at once', () => {
    const d = setup();
    d.use(d.me, 'flip');
    d.use(d.foe, 'flip');
    run(d, 1);
    expect([isFlipped(d.me), isFlipped(d.foe)]).toEqual([true, true]);
  });

  test('it only changes the view: words, speed and Lives stay the same', () => {
    const d = setup();
    const b = d.sendBullet(d.foe, { word: 'planet' });
    const { attackWord } = d.foe;
    d.use(d.me, 'flip');
    run(d, 1);
    expect([b.word, d.rate(d.foe, b), d.foe.lives, d.foe.attackWord]).toEqual(['planet', 1, 3, attackWord]);
  });

  test('the computer reads slower upside down, for both tasks, and does not waste one', () => {
    const d = setup();
    const bullet = d.sendBullet(d.foe, { word: 'planet' });
    const slow = () => [flip.botSlowdown!(d.foe, { kind: 'defend', bullet }, d), flip.botSlowdown!(d.foe, { kind: 'attack' }, d)];
    expect(slow()).toEqual([1, 1]);
    expect(flip.botWants!(d.me, d.foe, d)).toBe(true);
    d.use(d.me, 'flip');
    expect(flip.botWants!(d.me, d.foe, d)).toBe(false);
    run(d, 1);
    for (const s of slow()) {
      expect(s).toBeGreaterThanOrEqual(1.4);
      expect(s).toBeLessThanOrEqual(1.7);
    }
    run(d, 6);
    expect(slow()).toEqual([1, 1]);
  });
});

describe('the turn', () => {
  const play = (t: Turner, over: boolean, seconds: number, dt = 1 / 60) => {
    const seen: number[] = [];
    for (let s = 0; s < seconds; s += dt) {
      t.update(over, dt);
      seen.push(t.angle);
    }
    return seen;
  };

  test('goes over in about 0.4 s with a wobble, and rests exactly upside down', () => {
    const t = new Turner();
    const seen = play(t, true, 0.4);
    expect(Math.max(...seen)).toBeGreaterThan(Math.PI * 1.05);
    expect(Math.abs(t.angle - Math.PI)).toBeLessThan(0.4);
    play(t, true, 1);
    expect(t.angle).toBe(Math.PI);
  });

  test('comes back to exactly 0, also when it is interrupted or the frames are slow', () => {
    for (const dt of [1 / 144, 1 / 60, 0.1, 0.5]) {
      const t = new Turner();
      play(t, true, 0.15, dt);
      play(t, false, 0.1, dt);
      play(t, true, 0.3, dt);
      play(t, false, 3, dt);
      expect(t.angle).toBe(0);
    }
  });

  test('a kick while upside down wobbles it, without turning it back', () => {
    const t = new Turner();
    play(t, true, 2);
    t.kick();
    const seen = play(t, true, 2);
    expect(Math.max(...seen.map((a) => Math.abs(a - Math.PI)))).toBeGreaterThan(0.1);
    expect(Math.max(...seen.map((a) => Math.abs(a - Math.PI)))).toBeLessThan(0.8);
    expect(t.angle).toBe(Math.PI);
  });

  test('paused: nothing moves', () => {
    const t = new Turner();
    play(t, true, 0.1);
    const before = t.angle;
    t.update(true, 0);
    expect(t.angle).toBe(before);
  });
});

describe('the picture is never left upside down', () => {
  /** I am flipped, and so is the Enemy ship. */
  const flipped = () => {
    const d = setup();
    const view = flip.view!();
    const screen = blindScreen(d, [view]);
    const play = (seconds: number, held = false) => {
      for (let i = 0; i < seconds * 60; i++) {
        if (!held) d.update(1 / 60);
        screen.frame(held ? 0 : 1 / 60, { held });
      }
    };
    d.use(d.foe, 'flip');
    d.use(d.me, 'flip');
    play(2);
    expect([SCREEN_FLIP.angle, screen.enemy.root.rotation.z]).toEqual([Math.PI, Math.PI]);
    return { d, view, play, ...screen };
  };

  test('its time is up: it turns back, with a sound', () => {
    const { play, sounds, enemy } = flipped();
    play(5);
    expect([SCREEN_FLIP.angle, enemy.root.rotation.z]).toEqual([0, 0]);
    expect(sounds.filter((s) => s === 'flip.back')).toHaveLength(1);
  });

  test('the Match ends: it turns back at once, silently', () => {
    const { d, play, sounds, enemy } = flipped();
    d.winner = d.foe;
    play(1.5);
    expect([SCREEN_FLIP.angle, enemy.root.rotation.z]).toEqual([0, 0]);
    expect(sounds).not.toContain('flip.back');
  });

  test('the signal is lost: upright at once, and over again when the Match goes on', () => {
    const { play, view } = flipped();
    play(1 / 60, true);
    expect(SCREEN_FLIP.angle).toBe(0);
    play(1);
    expect(SCREEN_FLIP.angle).toBeGreaterThan(3);
    view.dispose!();
  });

  test('dispose (Peace, the opponent left, the next Match), in the middle of the turn too', () => {
    const { view, enemy, play, d } = flipped();
    d.me.effects.clear();
    play(0.1);
    view.dispose!();
    expect([SCREEN_FLIP.angle, enemy.root.rotation.z]).toEqual([0, 0]);
  });
});

test('every sound has finite samples and is not silent', () => {
  for (const def of Object.values(flip.sounds)) {
    const samples = Array.from(def.render() as Float32Array);
    const peak = samples.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    expect(samples.every(Number.isFinite)).toBe(true);
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThanOrEqual(1);
  }
});
