import { describe, expect, test } from 'vitest';
import type { SoundId } from '../audio/sounds';
import type { ScreenFlow } from '../flow/ScreenFlow';
import { runOf, type MatchKind, type PracticeKind } from '../flow/types';
import type { PracticeResult } from '../practice/PracticeSession';
import type { OnlineStats } from './endScreens';
import { simpleScreens } from './simpleScreens';
import { drawn, pass, practised, press } from './testing';

const RUN: PracticeResult = { survivedSeconds: 95, activeSeconds: 90, wordsTyped: 60, lettersTyped: 320, wrongSubmits: 4, accuracy: 0.94, averagePace: 3.5, peakPace: 5, wpm: 42, calibrationPace: 3, startLevel: 10, currentLevel: 60 };
const STATS: OnlineStats = { stats: { elapsed: 125, correctWords: 18, correctLetters: 100, wrongSubmits: 2, bulletsDestroyed: 12, bulletsArrived: 3, shotsFired: 6, shotsHit: 4, shotsDefended: 2 }, enemyDamage: 0.8 };

/** The result screen as the app shows it, for a run that just ended. */
function result(flow: ScreenFlow) {
  const sounds: SoundId[] = [];
  const asked: string[] = [];
  const end = simpleScreens(flow, () => (asked.push('classic'), RUN), () => null, { play: (id) => sounds.push(id) }, () => (asked.push('computer'), STATS), () => void asked.push('harder')).end;
  end.enter?.(flow.state());
  return { flow, sounds, asked, enter: () => end.enter?.(flow.state()), press: (...keys: string[]) => press(end, flow, ...keys), draw: (t = 5) => drawn(end, flow, t) };
}
const KINDS: PracticeKind[] = ['classic', 'powerUps'];
const WAITS: MatchKind[] = ['public', 'private'];

describe.each(KINDS)('the result of Practice (%s)', (kind) => {
  test('with no search open: play again, find an opponent, or the menu', () => {
    const grid = result(practised(kind)).draw();
    expect(grid.has('> PLAY AGAIN <')).toBe(true);
    expect(grid.has('FIND A REAL OPPONENT')).toBe(true);
    expect(grid.has('  MENU')).toBe(true);
    expect(grid.has('BACK TO WAITING')).toBe(false);
  });

  test('PLAY AGAIN runs the same kind again', () => {
    const r = result(practised(kind));
    r.press('Enter');
    expect(r.flow.state().screen).toBe('starting');
    expect(runOf(r.flow.state())?.kind).toBe(kind);
  });

  test.each([{ keys: ['1'] }, { keys: ['l', 'Enter'] }])('$keys looks for an opponent from here, and the screen says so', ({ keys }) => {
    const r = result(practised(kind));
    r.press(...keys);
    expect(runOf(r.flow.state())?.wait).toEqual({ kind: 'public' });
    expect(r.sounds.at(-1)).toBe('menuConfirm');
    const grid = r.draw();
    expect(grid.has('STILL SEARCHING FOR AN OPPONENT...')).toBe(true);
    expect(grid.has('FIND A REAL OPPONENT')).toBe(false);
    expect(grid.has('> PLAY AGAIN <')).toBe(true); // a second Enter plays on, it does not leave
  });

  test('MENU and Q go to the menu', () => {
    const enter = result(practised(kind));
    enter.press('h', 'Enter');
    expect(enter.flow.state().screen).toBe('menu');
    const q = result(practised(kind));
    q.press('q');
    expect(q.flow.state().screen).toBe('menu');
    expect(q.sounds).toEqual(['menuBack']);
  });

  test.each(WAITS)('with a %s search open the way out goes back to it', (wait) => {
    const r = result(practised(kind, 'lost', wait));
    const grid = r.draw();
    expect(grid.has(wait === 'public' ? 'STILL SEARCHING FOR AN OPPONENT...' : 'STILL WAITING FOR YOUR FRIEND...')).toBe(true);
    expect(grid.has('  MENU')).toBe(false);
    r.press('l');
    expect(r.draw().has('> BACK TO WAITING <')).toBe(true);
    r.press('Enter');
    expect(r.flow.state()).toMatchObject({ screen: 'waiting', kind: wait, phase: 'searching' });
    const q = result(practised(kind, 'lost', wait));
    q.press('q');
    expect(q.flow.state()).toMatchObject({ screen: 'waiting', kind: wait });
  });

  test('servers resting: only play again and the menu', () => {
    const flow = practised(kind);
    flow.setServersResting(true);
    const r = result(flow);
    expect(r.draw().has('OPPONENT')).toBe(false);
    r.press('1');
    expect(runOf(flow.state())?.wait).toBeNull();
    expect(r.sounds).toEqual([]);
    r.press('l', 'Enter');
    expect(flow.state().screen).toBe('menu');
  });

  test('fits the grid without collisions', () => {
    for (const wait of [null, ...WAITS])
      for (const how of ['won', 'lost', 'peace'] as const)
        for (const t of [0.5, 1.3, 5, 12.2]) {
          const grid = result(practised(kind, how, wait)).draw(t);
          expect(grid.problems).toEqual([]);
          expect(grid.covered()).toEqual([]);
        }
  });
});

describe('the result with power-ups', () => {
  test('is won or lost against the computer, with its stats', () => {
    const won = result(practised('powerUps', 'won'));
    expect(won.draw().has('WIN')).toBe(true);
    expect(won.draw().dump()).toContain('COMPUTER');
    expect(won.draw().has('4 OF 6')).toBe(true);
    const lost = result(practised('powerUps', 'lost'));
    expect(lost.draw().has('LOSE')).toBe(true);
    expect(lost.draw().has('80%')).toBe(true);
  });

  test('a run that ended in Peace shows Peace', () => {
    expect(result(practised('powerUps', 'peace')).draw().has('PEACE')).toBe(true);
  });

  test("never reads or settles Classic's result, so its best score stays", () => {
    const r = result(practised('powerUps', 'won'));
    r.draw();
    expect(r.asked).toContain('computer');
    expect(r.asked).not.toContain('classic');
  });
});

describe('after beating the computer', () => {
  const HARDER = 'WANT TO PLAY AGAINST A HARDER BOT?';
  const won = (wait: MatchKind | null = null) => result(practised('powerUps', 'won', wait));

  test('asks for a harder one, only after a win with power-ups', () => {
    const grid = won().draw();
    expect(grid.has(HARDER)).toBe(true);
    expect(grid.has('> YES <')).toBe(true);
    expect(grid.has('> PLAY AGAIN <')).toBe(false);
    expect(result(practised('powerUps', 'lost')).draw().has(HARDER)).toBe(false);
    expect(result(practised('classic')).draw().has(HARDER)).toBe(false);
  });

  test.each(['Enter', '1'])('YES (%s) makes it harder and plays at once', (key) => {
    const r = won('public');
    r.press(key);
    expect(r.asked.filter((a) => a === 'harder')).toHaveLength(1);
    expect(r.flow.state()).toMatchObject({ screen: 'starting', run: { kind: 'powerUps', wait: { kind: 'public' } } });
  });

  test('NO keeps it as it was and shows the usual options', () => {
    const r = won();
    r.press('l', 'Enter');
    expect(r.asked).not.toContain('harder');
    expect(r.flow.state().screen).toBe('end');
    const grid = r.draw();
    expect(grid.has(HARDER)).toBe(false);
    expect(grid.has('> PLAY AGAIN <')).toBe(true);
    r.press('Enter');
    expect(r.flow.state().screen).toBe('starting');
  });

  test('Q leaves without an answer, and a search goes on in sight', () => {
    const r = won('private');
    expect(r.draw().has('STILL WAITING FOR YOUR FRIEND...')).toBe(true);
    r.press('q');
    expect(r.flow.state().screen).toBe('waiting');
    expect(r.asked).not.toContain('harder');
  });

  test('asks again after the next win', () => {
    const r = won();
    r.press('l', 'Enter', 'Enter');
    pass(r.flow, 2);
    r.flow.matchEnded('won');
    r.enter();
    expect(r.draw().has(HARDER)).toBe(true);
  });
});
