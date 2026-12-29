import { describe, expect, test } from 'vitest';
import { FakeBackend } from '../flow/FakeNetwork';
import type { ScreenFlow } from '../flow/ScreenFlow';
import { runOf, type MatchKind } from '../flow/types';
import { drawn, newFlow, pass, press, searching } from './testing';
import { waitingScreen } from './waitingScreen';

const STRIP = 'WHILE YOU WAIT, PLAY A PRACTICE MATCH';
const waiting = (flow: ScreenFlow) => {
  const screen = waitingScreen(flow, () => {});
  screen.enter?.(flow.state());
  return { flow, screen, press: (...keys: string[]) => press(screen, flow, ...keys), draw: (t = 0) => drawn(screen, flow, t) };
};
const KINDS: MatchKind[] = ['public', 'private'];

describe.each(KINDS)('Practice while waiting (%s)', (kind) => {
  test('offers the two kinds, With power-ups selected', () => {
    const grid = waiting(searching(kind)).draw();
    expect(grid.has(STRIP)).toBe(true);
    expect(grid.has('> [1] WITH POWER-UPS <')).toBe(true);
    expect(grid.has('[2] CLASSIC')).toBe(true);
    expect(grid.has('> [2] CLASSIC')).toBe(false);
    expect(grid.colorOf('> [1] WITH POWER-UPS <')).toBe('yellow');
  });

  test('1, 2 and Enter start it; the search stays open', () => {
    const start = (...keys: string[]) => {
      const w = waiting(searching(kind));
      w.press(...keys);
      return runOf(w.flow.state());
    };
    expect(start('1')).toMatchObject({ kind: 'powerUps', wait: { kind } });
    expect(start('2')).toMatchObject({ kind: 'classic', wait: { kind } });
    expect(start('Enter')).toMatchObject({ kind: 'powerUps', wait: { kind } });
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'h', 'j', 'k', 'l']) expect(start(key, 'Enter')).toMatchObject({ kind: 'classic' });
  });

  test('only the title has a box, besides the Invite link', () => {
    const edges = waiting(searching(kind)).draw().lines().filter((l) => /\+-{20,}\+/.test(l));
    expect(edges).toHaveLength(kind === 'private' ? 4 : 2);
  });

  test('Enter held down from the how-to does not start it', () => {
    const w = waiting(searching(kind));
    w.screen.onKey?.({ key: 'Enter', repeat: true } as KeyboardEvent, w.flow.state());
    expect(w.flow.state().screen).toBe('waiting');
  });

  test('fits the grid without collisions, however long the wait', () => {
    const w = waiting(searching(kind));
    for (const t of [0, 0.4, 3, 9, 27, 300]) {
      pass(w.flow, 3);
      const grid = w.draw(t);
      expect(grid.problems).toEqual([]);
      expect(grid.covered()).toEqual([]);
    }
  });
});

describe('the waiting screen', () => {
  test('ELAPSED is the time of the search, Practice included, not of the screen', () => {
    const w = waiting(searching('public'));
    pass(w.flow, 65);
    expect(w.draw(2).has('ELAPSED 01:05')).toBe(true);
  });

  test('Private keeps the Invite link and its key', () => {
    const w = waiting(searching('private'));
    const s = w.flow.state();
    expect(w.draw().has(s.screen === 'waiting' ? s.inviteLink! : '?')).toBe(true);
    expect(w.draw().has('[C] COPY LINK')).toBe(true);
  });

  test('once an opponent is found Practice is no longer offered', () => {
    const backend = new FakeBackend();
    const flow = searching('public', backend);
    const w = waiting(flow);
    const connecting = { screen: 'waiting', kind: 'public', phase: 'connecting' } as const;
    const fake = Object.assign(Object.create(flow) as ScreenFlow, { state: () => connecting });
    const grid = drawn(w.screen, fake);
    expect(grid.has(STRIP)).toBe(false);
    expect(grid.has('OPPONENT FOUND!')).toBe(true);
    expect(grid.problems).toEqual([]);
    expect(grid.covered()).toEqual([]);
    w.screen.onKey?.({ key: '2' } as KeyboardEvent, connecting);
    expect(flow.state().screen).toBe('waiting');
  });

  test('Q still cancels', () => {
    const w = waiting(searching('public', new FakeBackend()));
    w.press('q');
    expect(w.flow.state().screen).toBe(newFlow().state().screen);
  });
});
