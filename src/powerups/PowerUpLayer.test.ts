import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { TextGrid } from '../render/AsciiRenderer';
import type { FrontText } from '../render/FrontText';
import { SCREEN_FLIP } from '../render/ScreenFilters';
import type { ViewParts } from '../view/AsciiGameView';
import { NOT_IDLE, type GameViewState } from '../view/GameViewState';
import type { PowerUpDraw } from '../view/GameView';
import type { MatchPhase } from '../screens/ScreenHost';
import { practiceOverlay } from '../screens/practiceOverlay';
import { loadWordList, type WordList } from '../words/wordLists';
import { Arena } from './Arena';
import { PowerUpLayer } from './PowerUpLayer';
import type { PowerUp, PowerUpView } from './types';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});
beforeEach(() => {
  SCREEN_FLIP.angle = 0;
});

const silent = { bus: 'effects', render: () => new Float32Array(1) } as const;
const powerUp = (id: PowerUp['id'], kind: PowerUp['kind'], view: PowerUpView, more: Partial<PowerUp> = {}): PowerUp => ({
  id, kind, name: id.toUpperCase(), blurb: '', warning: '', strength: 'light', color: 'green', sounds: { use: silent }, view: () => view, ...more,
});

/** A text layer that writes down what it was asked to show. */
const fakeText = () => {
  const said: string[] = [];
  const pictures: { row: number; height: number }[] = [];
  const text = {
    write: (_c: number, _r: number, s: string) => void said.push(s),
    writeScaled: (_c: number, _r: number, s: string) => void said.push(s),
    picture: (_c: number, row: number, _p: unknown, height: number) => void pictures.push({ row, height }),
    fill() {},
  } as unknown as TextGrid;
  return { text, said, pictures };
};

function setup(views: { ink?: PowerUpView; rocket?: PowerUpView } = {}, more: Partial<PowerUp> = {}) {
  const powerUps = [powerUp('ink', 'instant', views.ink ?? {}, more), powerUp('rocket', 'load', views.rocket ?? {})];
  const arena = new Arena({ list, powerUps, random: () => 0.5 });
  const played: string[] = [];
  let events = arena.drain().events;
  let sounds: string[] = [];
  const pull = () => {
    const out = arena.drain();
    events.push(...out.events);
    sounds.push(...out.sounds);
  };
  const source = {
    takeArenaEvents: () => (pull(), events.splice(0)),
    takeSounds: () => (pull(), sounds.splice(0)),
  };
  let draw: PowerUpDraw | null = null;
  const front = { center: vi.fn(), write: vi.fn(), picture: vi.fn(), clear: vi.fn() };
  const resetCamera = vi.fn();
  const stage = {
    parts: { cockpit: { attackRect: { col: 40, row: 30, width: 10, height: 2 } }, hitFx: { resetCamera } } as unknown as ViewParts,
    front: front as unknown as FrontText,
    setPowerUpLayer: (d: PowerUpDraw | null) => void (draw = d),
  };
  const layer = new PowerUpLayer({ arena, source, powerUps, stage, play: (id) => played.push(id) });
  const snapshot = (): GameViewState => ({
    lives: arena.me.lives, typedWord: arena.me.typed, attackWord: arena.me.attackWord, shots: [], enemyDamage: 0, pace: { player: 0, enemy: 0 }, idle: NOT_IDLE,
    wordBullets: arena.me.bullets.map((b) => ({ id: b.id, word: b.word, flight: b.flight })),
  });
  /** One frame of the game; returns the snapshot the view gets. */
  const frame = (dt = 0.02, phase: MatchPhase = 'playing') => {
    arena.update(dt);
    return layer.update(snapshot(), dt, phase);
  };
  const held: { row: number; height: number }[] = [];
  const say = (hidden = false) => {
    const { text, said, pictures } = fakeText();
    draw?.(text, hidden);
    held.push(...pictures);
    return said;
  };
  return { arena, layer, played, frame, say, held, front, resetCamera, snapshot, drawing: () => draw !== null };
}

describe('the snapshot', () => {
  test('glowing words glow, the others look normal, and the Match is not touched', () => {
    const { arena, frame } = setup();
    const plain = arena.sendBullet(arena.me, { word: 'planet' });
    arena.sendBullet(arena.me, { word: 'moon', glow: true });
    const [a, b] = frame().wordBullets;
    expect(a).toMatchObject({ id: plain.id, look: {} });
    expect(b.look).toMatchObject({ color: 'yellow' });
  });

  test('a view may change the snapshot (hide the Attack word) without changing the Match', () => {
    const { arena, frame } = setup({ ink: { before: (v) => void (v.state.attackWord = '####') } });
    const word = arena.me.attackWord;
    expect(frame().attackWord).toBe('####');
    expect(arena.me.attackWord).toBe(word);
  });

  test('the bar stays on its word while a faster one passes it', () => {
    const { arena, frame } = setup();
    const slow = arena.sendBullet(arena.me, { word: 'planet', flight: 0.5, flightSeconds: 10 });
    expect(frame().nextId).toBe(slow.id);
    arena.sendBullet(arena.me, { word: 'moon', flight: 0.5, flightSeconds: 1 });
    frame(0.1);
    expect(frame(0.1).nextId).toBe(slow.id);
  });

  test('a loaded power-up makes the Attack word big in its color, until the Match is over', () => {
    const { arena, frame } = setup();
    expect(frame().loaded).toBeNull();
    arena.use(arena.me, 'rocket');
    expect(frame().loaded).toMatchObject({ color: 'green' });
    expect(frame(0.02, 'over').loaded).toBeNull();
  });
});

describe('the frame', () => {
  test('a view hears every event of both sides once, before the scene is drawn', () => {
    const on = vi.fn();
    const { arena, frame } = setup({ ink: { on } });
    arena.use(arena.foe, 'ink');
    frame();
    frame();
    expect(on.mock.calls.map(([e]) => [e.type, e.side])).toEqual([['used', arena.foe]]);
  });

  test('while the Match is held, time stands still but it keeps drawing', () => {
    const seen: [number, number, boolean][] = [];
    const { layer, frame, say, snapshot } = setup({ ink: { draw: (v) => void seen.push([v.dt, v.t, v.held]) } });
    frame(0.5);
    say();
    layer.update(snapshot(), 0, 'held');
    say();
    layer.update(snapshot(), 0, 'held');
    say();
    expect(seen).toEqual([[0.5, 0.5, false], [0, 0.5, true], [0, 0.5, true]]);
  });

  test("with the opponent's signal lost only what I hold is drawn", () => {
    const draw = vi.fn();
    const { arena, frame, say, front } = setup({ ink: { draw } });
    arena.win(arena.me, 'ink');
    arena.use(arena.foe, 'ink');
    frame();
    front.center.mockClear();
    expect(say(true).join()).toContain('PRESS TAB');
    expect(draw).not.toHaveBeenCalled();
    expect(front.center).not.toHaveBeenCalled();
    say();
    expect(draw).toHaveBeenCalledOnce();
    expect(front.center).toHaveBeenCalled();
  });

  test('during the ending the effects go on, but nothing asks to be used or typed any more', () => {
    const [draw, drawLoaded] = [vi.fn(), vi.fn()];
    const { arena, frame, say } = setup({ rocket: { draw, drawLoaded } });
    arena.win(arena.me, 'ink');
    arena.use(arena.me, 'rocket');
    frame();
    arena.winner = arena.foe;
    expect(say().join()).toMatch(/TYPE IT TO FIRE/);
    expect(drawLoaded).toHaveBeenCalledOnce();
    frame(0.02, 'over');
    expect(say().join()).not.toMatch(/TAB|TYPE IT/);
    expect(draw).toHaveBeenCalledTimes(2);
    expect(drawLoaded).toHaveBeenCalledOnce();
  });
});

test('a Match that ends without a winner (Peace) leaves no effect on the screen', () => {
  const [draw, dispose] = [vi.fn(), vi.fn()];
  const { frame, say, drawing } = setup({ ink: { before: () => void (SCREEN_FLIP.angle = 3), draw, dispose } });
  frame();
  say();
  frame(0.02, 'over');
  say();
  expect(draw).toHaveBeenCalledOnce();
  expect(dispose).toHaveBeenCalledOnce();
  expect(SCREEN_FLIP.angle).toBe(0);
  expect(drawing()).toBe(true); // the glowing words and the banners go on until the screen changes
});

describe('the sounds', () => {
  test('winning, dropping, loading and a glowing word have theirs, for me only', () => {
    const { arena, frame, played } = setup();
    arena.win(arena.foe, 'ink');
    arena.use(arena.foe, 'rocket');
    arena.sendBullet(arena.foe, { word: 'moon', glow: true });
    frame();
    expect(played).toEqual(['rocket.use']); // every use is heard by both
    played.length = 0;
    arena.win(arena.me, 'ink');
    arena.win(arena.me, 'ink');
    arena.win(arena.me, 'ink');
    arena.use(arena.me, 'rocket');
    arena.sendBullet(arena.me, { word: 'moon', glow: true });
    frame();
    expect(new Set(played)).toEqual(new Set(['core.won', 'core.dropped', 'core.loaded', 'rocket.use', 'core.glow']));
  });

  test('each sound plays once per frame, the ones the views ask for included', () => {
    const { arena, frame, played } = setup({ ink: { on: (e, v) => (e.type === 'fired' ? v.arena.sound('ink.splat') : undefined) } });
    for (const word of ['moon', 'planet', 'star']) arena.sendBullet(arena.me, { word, glow: true });
    arena.sound('ink.splat');
    frame();
    expect(played.sort()).toEqual(['core.glow', 'ink.splat']);
    frame();
    expect(played).toHaveLength(2);
  });
});

test('disposed, it leaves nothing behind', () => {
  const dispose = vi.fn();
  const { frame, layer, drawing, resetCamera, front } = setup({ ink: { before: () => void (SCREEN_FLIP.angle = 2), dispose } });
  frame();
  expect(drawing()).toBe(true);
  layer.dispose();
  expect(drawing()).toBe(false);
  expect(dispose).toHaveBeenCalledOnce();
  expect(SCREEN_FLIP.angle).toBe(0);
  expect(resetCamera).toHaveBeenCalled();
  expect(front.clear).toHaveBeenCalled();
});

describe('a power-up whose view breaks', () => {
  test.each(['on', 'before', 'draw', 'drawLoaded', 'dispose'] as const)('%s throws: the game goes on, without that one', (hook) => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = vi.fn(() => {
      throw new Error('broken view');
    });
    const other = vi.fn();
    const { arena, layer, frame, say } = setup({ rocket: { [hook]: broken }, ink: { draw: other } });
    arena.use(arena.me, 'rocket');
    for (let i = 0; i < 3; i++) {
      frame();
      say();
    }
    layer.dispose();
    expect(broken).toHaveBeenCalledTimes(hook === 'dispose' ? 2 : 1); // a failed dispose gets one more try
    expect(other).toHaveBeenCalledTimes(3);
    expect(logged).toHaveBeenCalledTimes(1);
    logged.mockRestore();
  });
});

test('the banners fit between the notes of a Practice run and the held power-ups', () => {
  const { arena, frame, say, held, front } = setup();
  const notes: number[] = [];
  practiceOverlay({ writeScaled: (_c: number, r: number, _s: string, scale: number) => void notes.push(r + scale) } as unknown as TextGrid, 0, { kind: 'public' });
  arena.me.slots.push('ink');
  arena.use(arena.me, 'ink');
  arena.use(arena.foe, 'ink');
  // Until the held one has flown to its place.
  for (let i = 0; i < 80; i++) {
    frame();
    front.picture.mockClear();
    front.center.mockClear();
    say();
  }
  expect(front.picture).toHaveBeenCalledTimes(2);
  // A row of air, so the glow of the picture doesn't reach the letters.
  for (const [, row, , height] of front.picture.mock.calls) expect(row - height / 2).toBeGreaterThanOrEqual(Math.max(...notes) + 1);
  const { row, height } = held.at(-1)!;
  for (const [r, , , more] of front.center.mock.calls) expect(r + (more?.scale ?? 1)).toBeLessThan(row - height / 2);
});
