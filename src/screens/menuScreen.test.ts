import { describe, expect, test } from 'vitest';
import type { ScreenFlow } from '../flow/ScreenFlow';
import { menuScreen } from './menuScreen';
import { drawn, newFlow, press } from './testing';

const menu = (flow: ScreenFlow = newFlow()) => {
  const screen = menuScreen(flow, () => {});
  screen.enter?.(flow.state());
  return { flow, screen, press: (...keys: string[]) => press(screen, flow, ...keys), draw: (t = 0) => drawn(screen, flow, t) };
};
const runKind = (flow: ScreenFlow) => {
  const s = flow.state();
  return s.screen === 'starting' ? s.run?.kind : null;
};

describe('the Practice card', () => {
  test('mentions both kinds', () => {
    const text = menu().draw().dump();
    expect(text).toContain('CLASSIC');
    expect(text).toContain('POWER-UPS');
  });

  test.each(['Enter', '1'])('%s opens the choice in place of the cards, without starting anything', (key) => {
    const m = menu();
    m.press(key);
    expect(m.flow.state().screen).toBe('menu');
    const grid = m.draw();
    expect(grid.has('[2] CLASSIC')).toBe(true);
    expect(grid.has('[1] WITH POWER-UPS')).toBe(true);
    expect(grid.has('PUBLIC MATCH')).toBe(false);
  });
});

describe('the Practice choice', () => {
  const open = (flow = newFlow()) => {
    const m = menu(flow);
    m.press('Enter');
    return m;
  };

  /** What starts: the kind, and whether a search is open. */
  const started = (flow: ScreenFlow) => {
    const s = flow.state();
    return s.screen === 'starting' ? [s.run?.kind, s.run?.wait?.kind ?? null] : null;
  };

  test('picking a kind asks about searching for a real opponent before anything starts', () => {
    const m = open();
    m.press('2');
    expect(m.flow.state().screen).toBe('menu');
    const grid = m.draw();
    expect(grid.has('SEARCH FOR A REAL OPPONENT WHILE YOU PLAY?')).toBe(true);
    expect(grid.has('[1] YES, SEARCH')).toBe(true);
    expect(grid.has('[2] NO, JUST PRACTICE')).toBe(true);
    expect(grid.has('[2] CLASSIC')).toBe(false);
  });

  test.each([
    { keys: ['1', '1'], run: ['powerUps', 'public'] },
    { keys: ['1', '2'], run: ['powerUps', null] },
    { keys: ['2', '1'], run: ['classic', 'public'] },
    { keys: ['2', '2'], run: ['classic', null] },
    { keys: ['Enter', 'Enter'], run: ['powerUps', 'public'] },
    { keys: ['l', 'Enter', 'ArrowRight', 'Enter'], run: ['classic', null] },
  ])('$keys starts $run', ({ keys, run }) => {
    const m = open();
    m.press(...keys);
    expect(started(m.flow)).toEqual(run);
  });

  test.each(['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'h', 'j', 'k', 'l'])('%s moves to the other one', (key) => {
    const m = open();
    m.press(key, 'Enter', '2');
    expect(started(m.flow)).toEqual(['classic', null]);
  });

  test('a key held down from the first question does not answer the second', () => {
    const m = open();
    m.press('1');
    m.screen.onKey?.({ key: '1', repeat: true } as KeyboardEvent, m.flow.state());
    expect(m.flow.state().screen).toBe('menu');
  });

  test('Esc goes back one step at a time, keeping the kind picked', () => {
    const m = open();
    m.press('2', 'Escape');
    expect(m.draw().has('[2] CLASSIC')).toBe(true);
    m.press('Enter', '2');
    expect(started(m.flow)).toEqual(['classic', null]);
  });

  test('servers that go resting meanwhile take the question away', () => {
    const m = open();
    m.press('1');
    m.flow.setServersResting(true);
    expect(m.draw().has('[2] CLASSIC')).toBe(true);
  });

  test('a key held down from the card does not pick', () => {
    const m = open();
    m.screen.onKey?.({ key: 'Enter', repeat: true } as KeyboardEvent, m.flow.state());
    expect(m.flow.state().screen).toBe('menu');
  });

  test.each(['Escape', 'q', 'Q'])('%s goes back to the cards', (key) => {
    const m = open();
    m.press(key);
    expect(m.flow.state().screen).toBe('menu');
    expect(m.draw().has('PUBLIC MATCH')).toBe(true);
  });

  test('3 does nothing: the Private card is not there', () => {
    const m = open();
    m.press('3');
    expect(m.flow.state().screen).toBe('menu');
  });

  test('is closed when the menu comes up again', () => {
    const m = open();
    m.screen.enter?.(m.flow.state());
    expect(m.draw().has('PUBLIC MATCH')).toBe(true);
  });

  test('while the servers rest it starts at once, with no question, and Tab still changes the language', () => {
    const flow = newFlow();
    flow.setServersResting(true);
    const m = open(flow);
    m.press('Tab');
    expect(flow.language()).toBe('es');
    const grid = m.draw();
    expect(grid.has('[1] WITH POWER-UPS')).toBe(true);
    expect(grid.has(' SERVERS RESTING ')).toBe(true);
    m.press('2');
    expect(runKind(flow)).toBe('classic');
  });

  test('the footer tells its keys', () => {
    const footer = open().draw().lines()[43];
    expect(footer).toContain('ESC OR Q BACK');
    expect(footer).not.toContain('1-3');
  });

  test.each([false, true])('fits the grid without collisions (resting: %s)', (resting) => {
    for (const keys of [[], ['Enter'], ['Enter', 'l'], ...(resting ? [] : [['Enter', 'Enter'], ['Enter', '2', 'l']])]) {
      const flow = newFlow();
      flow.setServersResting(resting);
      const m = menu(flow);
      m.press(...keys);
      const grid = m.draw();
      expect(grid.problems).toEqual([]);
      expect(grid.covered()).toEqual([]);
    }
  });
});
