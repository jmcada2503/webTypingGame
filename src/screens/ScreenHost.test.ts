import { afterEach, describe, expect, test, vi } from 'vitest';
import type { GameSession, SessionStatus } from '../app/GameSession';
import { FakeBackend } from '../flow/FakeNetwork';
import { ScreenFlow } from '../flow/ScreenFlow';
import { RESUME_SECONDS, type PlayMode, type PracticeKind, type PracticeRun } from '../flow/types';
import type { TypingInput } from '../input/TypingInput';
import type { TextGrid } from '../render/AsciiRenderer';
import type { GameView, PowerUpDraw } from '../view/GameView';
import { NOT_IDLE, type GameViewState, type ViewEvent } from '../view/GameViewState';
import { endingFrame, type EndingFrame } from './endings';
import type { Screen, ScreenSet } from './Screen';
import type { LinkFx } from './linkFx';
import { ScreenHost, type CreateLayer, type MatchLayer, type MatchPhase } from './ScreenHost';

class FakeView implements GameView {
  canvas = {} as HTMLCanvasElement;
  screenDraw: unknown = 'unset';
  overlayDraw: ((text: TextGrid, dt: number) => void) | null = null;
  render() {}
  trigger() {}
  resize() {}
  dispose() {}
  setScreen(draw: unknown) {
    this.screenDraw = draw;
  }
  setOverlay(draw: ((text: TextGrid, dt: number) => void) | null) {
    this.overlayDraw = draw;
  }
  setPowerUpLayer(_draw: PowerUpDraw | null) {}
  linkFx: LinkFx | null = null;
  setLinkFx(fx: LinkFx | null) {
    this.linkFx = fx;
  }
  ending: EndingFrame | null = null;
  setEnding(frame: EndingFrame | null) {
    this.ending = frame;
  }
}

const state = (lives: number, pace = 0): GameViewState => ({ lives, typedWord: '', attackWord: 'rocket', wordBullets: [], shots: [], enemyDamage: 0, pace: { player: pace, enemy: pace }, idle: NOT_IDLE });

/** A Match session the tests drive by hand. */
class FakeMatch implements GameSession {
  status: SessionStatus = 'idle';
  started = false;
  disposed = false;
  attached: TypingInput | null = null;
  updates = 0;
  next: ViewEvent[] = [];
  lives = 3;
  paceNow = 0;
  held = false;
  constructor(
    readonly mode: PlayMode,
    readonly run: PracticeRun | null,
  ) {}
  hold(held: boolean) {
    this.held = held;
  }
  used = 0;
  usePowerUp() {
    this.used++;
  }
  start() {
    this.started = true;
    this.status = 'running';
  }
  dispose() {
    this.disposed = true;
  }
  attachInput(input: TypingInput) {
    this.attached = input;
  }
  update() {
    this.updates++;
    const events = this.next;
    this.next = [];
    return events;
  }
  state() {
    return state(this.lives, this.paceNow);
  }
}

class FakeInput implements TypingInput {
  typedWord = '';
  enabled: boolean[] = [];
  onChange() {
    return () => {};
  }
  onSubmit() {
    return () => {};
  }
  clear() {}
  setEnabled(on: boolean) {
    this.enabled.push(on);
  }
  dispose() {}
}

const blankScreen = { draw() {}, onKey() {} } satisfies Screen;
const screens = (): ScreenSet => ({ menu: blankScreen, howto: blankScreen, waiting: blankScreen, countdown: blankScreen, match: blankScreen, end: blankScreen, opponentLeft: blankScreen, error: blankScreen });

/** Stands in for the match sounds: writes down what the host hands it. */
const fakeSounds = () => {
  const log: { events: ViewEvent[]; frames: number } = { events: [], frames: 0 };
  return { log, sink: { events: (e: readonly ViewEvent[]) => log.events.push(...e), frame: () => void log.frames++ } };
};

const setup = (sounds?: ReturnType<typeof fakeSounds>['sink'], createLayer?: CreateLayer) => {
  const backend = new FakeBackend();
  const endpoint = backend.connect();
  const flow = new ScreenFlow(endpoint);
  const view = new FakeView();
  const made: FakeMatch[] = [];
  const host = new ScreenHost(view, flow, screens(), (mode, practice) => {
    const m = new FakeMatch(mode, practice);
    made.push(m);
    return m;
  }, sounds, createLayer);
  const input = new FakeInput();
  host.attachInput(input);
  /** Advance the app in small frames. */
  const run = (seconds: number) => {
    const events: ViewEvent[] = [];
    for (let t = 0; t < seconds - 1e-9; t += 0.05) events.push(...host.update(0.05));
    return events;
  };
  return { flow, view, host, made, input, run, backend, endpoint };
};
/** Practice, from the menu to the first frame of the running Match. */
const intoPracticeMatch = (ctx: ReturnType<typeof setup>, kind: PracticeKind = 'classic') => {
  ctx.flow.practise(kind);
  ctx.run(1.8 + 0.3);
};

/** What the overlay writes now. */
const overlayText = (view: FakeView) => {
  const lines: string[] = [];
  const grid: TextGrid = { cols: 128, rows: 45, fill() {}, clear() {}, picture() {}, write: (_c, _r, s) => void lines.push(s), writeScaled: (_c, _r, s) => void lines.push(s) };
  view.overlayDraw?.(grid, 0);
  return lines.join(' ');
};

/** The host listening to a keyboard; `movesFocus` says whether the browser would still have moved its focus. */
const withKeyboard = <T extends ReturnType<typeof setup>>(make: () => T) => {
  const keyboard = new EventTarget();
  vi.stubGlobal('window', keyboard);
  const ctx = make();
  ctx.host.start();
  const press = (key: string, more: Partial<KeyboardEvent> = {}) => {
    const e = Object.assign(new Event('keydown', { cancelable: true }), { key, ...more });
    keyboard.dispatchEvent(e);
    return { movesFocus: !e.defaultPrevented };
  };
  return { ...ctx, press, tab: (more: Partial<KeyboardEvent> = {}) => press('Tab', more) };
};

/** An online Match just begun: out of the menu, found, counted down. */
const intoOnlineMatch = (...args: Parameters<typeof setup>) => {
  const ctx = setup(...args);
  const otherEndpoint = ctx.backend.connect();
  const other = new ScreenFlow(otherEndpoint);
  other.choose('public');
  other.confirm();
  ctx.flow.choose('public');
  ctx.flow.confirm();
  ctx.run(5 + 1.8 + 0.3);
  expect(ctx.made[0].mode).toBe('versus');
  return { ...ctx, otherEndpoint };
};

describe('The Match screen', () => {
  test('a Match session is created only when the Match begins, not during the TV gap', () => {
    const ctx = setup();
    ctx.flow.choose('practice'); // Practice has no Countdown: straight to the TV gap

    ctx.run(1.5);
    expect(ctx.flow.state().screen).toBe('starting');
    expect(ctx.made).toHaveLength(0);

    ctx.run(0.5);
    expect(ctx.flow.state().screen).toBe('match');
    expect(ctx.made).toHaveLength(1);
    expect(ctx.made[0].mode).toBe('practice');
    expect(ctx.made[0].started).toBe(true);
  });

  test('the new session gets the typing input', () => {
    const ctx = setup();
    intoPracticeMatch(ctx);
    expect(ctx.made[0].attached).toBe(ctx.input);
  });

  test('while the Match runs, its events and snapshot go to the view', () => {
    const ctx = setup();
    intoPracticeMatch(ctx);
    ctx.made[0].lives = 2;
    ctx.made[0].next = [{ type: 'lifeLost' }];

    expect(ctx.host.update(0.05)).toEqual([{ type: 'lifeLost' }]);
    expect(ctx.host.state().lives).toBe(2);
  });

  test('before the Match begins the game scene is idle (full Lives, nothing flying)', () => {
    const ctx = setup();
    expect(ctx.host.state()).toMatchObject({ lives: 3, wordBullets: [] });
  });

  test('when the session ends, the flow is told how it went and shows the end screen', () => {
    const ctx = setup();
    intoPracticeMatch(ctx);

    ctx.made[0].status = 'lost';
    ctx.run(0.1);

    expect(ctx.flow.state()).toMatchObject({ screen: 'end', mode: 'practice' });
  });

  test.each(['won', 'lost', 'peace'] as const)('an online %s Match is reported as it ended', (result) => {
    const ctx = setup();
    const other = new ScreenFlow(ctx.backend.connect());
    other.choose('public');
    other.confirm();
    ctx.flow.choose('public');
    ctx.flow.confirm(); // pairs with the other player: Countdown for both
    ctx.run(5 + 1.8 + 0.3);
    expect(ctx.made[0].mode).toBe('versus');

    ctx.made[0].status = result;
    ctx.run(0.1);

    expect(ctx.flow.state()).toMatchObject({ screen: 'end', mode: 'versus', result });
  });

  test('a session is not updated again once it has ended', () => {
    const ctx = setup();
    intoPracticeMatch(ctx);
    ctx.made[0].status = 'lost';
    ctx.run(0.1);
    const updates = ctx.made[0].updates;

    ctx.run(1);

    expect(ctx.made[0].updates).toBe(updates);
  });

  test('playing again creates a fresh session and disposes the old one', () => {
    const ctx = setup();
    intoPracticeMatch(ctx);
    ctx.made[0].status = 'lost';
    ctx.run(3.8 + 1.8 + 0.2); // the Lose ending, then TV off / black / on to the end screen

    ctx.flow.playAgain();
    ctx.run(1.8 + 0.5);

    expect(ctx.made).toHaveLength(2);
    expect(ctx.made[0].disposed).toBe(true);
    expect(ctx.made[1].started).toBe(true);
  });
});

describe('Input and the GO flash', () => {
  test('typing is only on while the Match runs and no screen-change effect is playing', () => {
    const ctx = setup();
    expect(ctx.input.enabled.at(-1)).toBe(false);

    ctx.flow.choose('practice');
    ctx.run(1.5);
    expect(ctx.input.enabled.at(-1)).toBe(false); // still in the TV gap

    ctx.run(0.5);
    expect(ctx.input.enabled.at(-1)).toBe(true);

    ctx.made[0].status = 'lost';
    ctx.run(0.3); // the glitch to the end screen starts
    expect(ctx.input.enabled.at(-1)).toBe(false);
  });

  test('the GO flash is drawn over an online Match right after it begins, and removed afterwards', () => {
    const ctx = setup();
    const other = new ScreenFlow(ctx.backend.connect());
    other.choose('public');
    other.confirm();
    ctx.flow.choose('public');
    ctx.flow.confirm();
    ctx.run(5 + 1.8 + 0.05);
    expect(ctx.view.overlayDraw).not.toBeNull();

    ctx.run(1.5);
    expect(ctx.view.overlayDraw).toBeNull();
  });

  test('Practice has no Countdown, so no GO flash either', () => {
    const ctx = setup();
    ctx.flow.choose('practice');
    ctx.run(1.8 + 0.05);
    expect(ctx.made).toHaveLength(1);
    expect(overlayText(ctx.view)).not.toMatch(/\bGO\b/);
  });
});

describe('Online endings', () => {
  /** An online Match that is running (the opponent is the fake backend's other player). */
  const sceneIsShown = (ctx: ReturnType<typeof setup>) => ctx.view.screenDraw === null;

  test('a Win keeps the Match scene for 1.6 s with the ending applied, then changes to the end screen', () => {
    const ctx = intoOnlineMatch();
    ctx.made[0].status = 'won';

    ctx.run(0.1);
    expect(ctx.flow.state()).toMatchObject({ screen: 'end', result: 'won' }); // the flow already knows
    expect(sceneIsShown(ctx)).toBe(true); // but the scene is still on screen
    expect(ctx.view.ending).not.toBeNull();

    ctx.run(1.3);
    expect(sceneIsShown(ctx)).toBe(true);

    ctx.run(0.5); // 1.6 s have passed: the glitch (0.3 s) swaps the screen
    expect(sceneIsShown(ctx)).toBe(false);
    expect(ctx.view.ending).toBeNull();
  });

  test('the Win destroys the Enemy ship once, with its explosion event', () => {
    const ctx = intoOnlineMatch();
    ctx.made[0].status = 'won';

    const events = ctx.run(3);

    expect(events.filter((e) => e.type === 'enemyDestroyed')).toHaveLength(1);
  });

  test('a Lose waits 5.2 s, then the TV goes off, stays black for 1 s, and comes on at the end screen', () => {
    const ctx = intoOnlineMatch();
    ctx.made[0].status = 'lost';

    ctx.run(5.1);
    expect(sceneIsShown(ctx)).toBe(true);

    ctx.run(0.5 + 0.9); // TV off has swapped the screen, it is black for the 1 s hold
    expect(ctx.view.ending).toBeNull();

    ctx.run(1.5);
    expect(ctx.flow.state()).toMatchObject({ screen: 'end', result: 'lost' });
    expect(sceneIsShown(ctx)).toBe(false);
  });

  test('a Peace holds the scene for 4.6 s while the ending moves the ship away', () => {
    const ctx = intoOnlineMatch();
    ctx.made[0].status = 'peace';

    ctx.run(2);
    expect(ctx.view.ending?.enemyOffset.x).toBeGreaterThan(0);
    expect(sceneIsShown(ctx)).toBe(true);

    ctx.run(3);
    expect(sceneIsShown(ctx)).toBe(false);
  });

  test('the Rematch window only starts when the end screen is up, not while the ending plays', () => {
    const ctx = intoOnlineMatch();
    ctx.made[0].status = 'peace';

    ctx.run(3);
    expect(ctx.flow.state()).toMatchObject({ rematch: { status: 'available', secondsLeft: 10 } });

    ctx.run(2.2); // the ending is over and the screen has changed
    ctx.run(2);
    expect(ctx.flow.state()).toMatchObject({ rematch: { status: 'available' } });
    const left = (ctx.flow.state() as { rematch: { secondsLeft: number } }).rematch.secondsLeft;
    expect(left).toBeGreaterThan(7.5);
    expect(left).toBeLessThan(9);
  });

  test('after a Win and after a Lose the Rematch window starts at the same moment: when the loser\'s end screen is up', () => {
    const left = (ctx: ReturnType<typeof intoOnlineMatch>) => (ctx.flow.state() as { rematch: { secondsLeft: number } }).rematch.secondsLeft;
    const win = intoOnlineMatch();
    win.made[0].status = 'won';
    win.run(4); // the winner's end screen has been up for a while, but the clock waits
    expect(win.flow.state()).toMatchObject({ screen: 'end', result: 'won' });
    expect(left(win)).toBe(10);

    const lose = intoOnlineMatch();
    lose.made[0].status = 'lost';
    lose.run(5.3);
    expect(left(lose)).toBe(10);

    win.run(2.5); // 6.5 s after the result on both sides
    lose.run(1.2);
    expect(left(win)).toBeCloseTo(left(lose), 1);
    expect(left(win)).toBeLessThan(10);
    expect(left(win)).toBeGreaterThan(8.5);
  });

  test('typing stays off during the ending, and the Match session is not updated any more', () => {
    const ctx = intoOnlineMatch();
    ctx.made[0].status = 'lost';
    ctx.run(0.1);
    const updates = ctx.made[0].updates;

    ctx.run(2);

    expect(ctx.input.enabled.at(-1)).toBe(false);
    expect(ctx.made[0].updates).toBe(updates);
  });

  test('during a Peace the Idle nudge hands over to its PEACE!! label, and during a Lose the Pace slows to a stop', () => {
    const peace = intoOnlineMatch();
    peace.made[0].status = 'peace';
    peace.run(1);
    expect(peace.host.state().idle).toEqual({ nudging: false, opponentIdle: false, peaceIn: 0 });

    const lose = intoOnlineMatch();
    lose.made[0].paceNow = 4;
    lose.made[0].status = 'lost';
    lose.run(0.9);
    expect(lose.host.state().pace.player).toBeCloseTo(2, 0);
    lose.run(1);
    expect(lose.host.state().pace.player).toBeCloseTo(0, 5);
  });

  test('Practice plays the online Lose ending: 5.2 s of the Enemy ship flying over, then TV off / black / on', () => {
    const ctx = setup();
    intoPracticeMatch(ctx);
    ctx.made[0].paceNow = 2;
    ctx.made[0].status = 'lost';

    ctx.run(2);
    expect(ctx.flow.state()).toMatchObject({ screen: 'end', mode: 'practice' }); // the flow already knows
    expect(sceneIsShown(ctx)).toBe(true);
    expect(ctx.view.ending?.dim).toBeCloseTo(endingFrame('lost', 2).dim, 5); // the same frames as the online Lose
    expect(ctx.host.state().pace.player).toBeCloseTo(0, 5); // the stars have stopped

    ctx.run(3.1);
    expect(sceneIsShown(ctx)).toBe(true);

    ctx.run(0.5 + 0.9); // TV off has swapped the screen, black for the 1 s hold
    expect(ctx.view.ending).toBeNull();
    expect(sceneIsShown(ctx)).toBe(false);
  });

  test('an opponent who leaves ends the Match at once, with no ending scene', () => {
    const ctx = intoOnlineMatch();
    ctx.backend.drop(ctx.otherEndpoint); // the opponent's connection drops; after the grace they are gone
    ctx.run(10.5 + 0.5);

    expect(ctx.flow.state()).toMatchObject({ screen: 'opponentLeft' });
    expect(ctx.view.ending).toBeNull();
    expect(sceneIsShown(ctx)).toBe(false);
  });
});

describe("While the opponent's signal is lost", () => {
  test('the Match is held and typing is off, from the drop until the resume countdown is over', () => {
    const ctx = intoOnlineMatch();
    expect(ctx.made[0].held).toBe(false);
    expect(ctx.input.enabled.at(-1)).toBe(true);

    ctx.backend.drop(ctx.otherEndpoint);
    ctx.run(0.1);
    expect(ctx.made[0].held).toBe(true);
    expect(ctx.input.enabled.at(-1)).toBe(false);

    ctx.run(3);
    ctx.backend.reconnect(ctx.otherEndpoint); // the resume countdown (5.8 s) starts: still held
    ctx.run(5.5);
    expect(ctx.made[0].held).toBe(true);
    expect(ctx.input.enabled.at(-1)).toBe(false);

    ctx.run(0.5);
    expect(ctx.made[0].held).toBe(false);
    expect(ctx.input.enabled.at(-1)).toBe(true);
  });

  test('the view is told how long the signal has been lost, and starts again from 0 with each new loss', () => {
    const ctx = intoOnlineMatch();
    expect(ctx.view.linkFx).toBeNull();

    ctx.backend.drop(ctx.otherEndpoint);
    ctx.run(2);
    expect(ctx.view.linkFx).toMatchObject({ kind: 'away', losses: 1 });
    expect((ctx.view.linkFx as { t: number }).t).toBeCloseTo(2, 0);
    expect((ctx.view.linkFx as { secondsLeft: number }).secondsLeft).toBeCloseTo(8, 0);

    ctx.backend.reconnect(ctx.otherEndpoint);
    ctx.run(1);
    expect(ctx.view.linkFx).toMatchObject({ kind: 'back' });
    expect((ctx.view.linkFx as { secondsLeft: number }).secondsLeft).toBeLessThan(RESUME_SECONDS);

    ctx.backend.drop(ctx.otherEndpoint); // the second loss
    ctx.run(0.3);
    expect(ctx.view.linkFx).toMatchObject({ kind: 'away', losses: 2 });
    expect((ctx.view.linkFx as { t: number }).t).toBeLessThan(0.6);
  });

  test('after the resume countdown the effect is gone', () => {
    const ctx = intoOnlineMatch();
    ctx.backend.drop(ctx.otherEndpoint);
    ctx.run(1);
    ctx.backend.reconnect(ctx.otherEndpoint);
    ctx.run(RESUME_SECONDS + 0.3);
    expect(ctx.view.linkFx).toBeNull();
  });

  test('Practice is never held', () => {
    const ctx = setup();
    intoPracticeMatch(ctx);
    ctx.run(1);
    expect(ctx.made[0].held).toBe(false);
  });
});

describe('Match sounds', () => {
  test('the Match events and a frame of its state go to the sounds while the Match runs', () => {
    const { log, sink } = fakeSounds();
    const ctx = setup(sink);
    intoPracticeMatch(ctx);
    const frames = log.frames;
    ctx.made[0].next = [{ type: 'lifeLost' }, { type: 'lastLife' }];

    ctx.run(0.05);

    expect(log.events.map((e) => e.type)).toEqual(['lifeLost', 'lastLife']);
    expect(log.frames).toBe(frames + 1);
  });

  test('nothing goes to the sounds outside a Match (menu, waiting)', () => {
    const { log, sink } = fakeSounds();
    const ctx = setup(sink);
    ctx.run(1);
    expect(log).toEqual({ events: [], frames: 0 });
  });

  test('a host with no sounds runs as before', () => {
    const ctx = setup();
    intoPracticeMatch(ctx);
    ctx.made[0].next = [{ type: 'lifeLost' }];
    expect(() => ctx.run(0.05)).not.toThrow();
  });

  test('online, words landing together sound once, and the hit that ends the Match is no alarm', () => {
    const { log, sink } = fakeSounds();
    const ctx = intoOnlineMatch(sink);
    ctx.made[0].next = [{ type: 'wordBulletArrived', id: 'a' }, { type: 'lifeLost' }, { type: 'wordBulletArrived', id: 'b' }, { type: 'lifeLost' }, { type: 'lastLife' }];
    ctx.made[0].update = function () {
      this.status = 'lost'; // it ends in this very frame
      return this.next;
    };
    log.events = [];
    ctx.run(0.05);
    expect(log.events.map((e) => e.type)).toEqual(['wordBulletArrived', 'lifeLost']);
  });
});

describe('The power-ups of a Match', () => {
  /** A layer that writes down every frame it gets: how far time moved, and whether the Match was over. */
  const fakeLayer = () => {
    const log = { frames: [] as { dt: number; phase: MatchPhase }[], disposed: 0, made: [] as GameSession[] };
    const layer: MatchLayer = {
      update: (state, dt, phase) => (log.frames.push({ dt, phase }), { ...state, attackWord: '####' }),
      dispose: () => void log.disposed++,
    };
    const create = (match: GameSession) => ((match as FakeMatch).mode === 'versus' ? (log.made.push(match), layer) : null);
    return { log, create };
  };
  const online = () => {
    const { log, create } = fakeLayer();
    return { log, ...intoOnlineMatch(undefined, create) };
  };

  test('they come with the Match and dress what the view gets, every frame', () => {
    const ctx = online();
    expect(ctx.log.made).toEqual([ctx.made[0]]);
    ctx.log.frames = [];
    ctx.run(0.2);
    expect(ctx.log.frames).toEqual(Array(4).fill({ dt: 0.05, phase: 'playing' }));
    expect(ctx.host.state().attackWord).toBe('####');
  });

  test('Practice has none', () => {
    const { log, create } = fakeLayer();
    const ctx = setup(undefined, create);
    intoPracticeMatch(ctx);
    ctx.run(0.2);
    expect(log.frames).toEqual([]);
    expect(ctx.host.state().attackWord).toBe('rocket');
  });

  test("time stands still for them while the opponent's signal is lost and during the resume countdown", () => {
    const ctx = online();
    ctx.backend.drop(ctx.otherEndpoint);
    ctx.log.frames = [];
    ctx.run(1);
    ctx.backend.reconnect(ctx.otherEndpoint);
    ctx.run(1);
    expect(ctx.log.frames).toHaveLength(40);
    expect(ctx.log.frames.every((f) => f.dt === 0 && f.phase === 'held')).toBe(true);
    ctx.run(RESUME_SECONDS);
    expect(ctx.log.frames.at(-1)).toEqual({ dt: 0.05, phase: 'playing' });
  });

  test('they stay for the ending and go with the Match screen', () => {
    const ctx = online();
    ctx.made[0].status = 'lost';
    ctx.log.frames = [];
    ctx.run(5);
    expect(ctx.log.frames.at(-1)).toEqual({ dt: 0.05, phase: 'over' });
    expect(ctx.log.disposed).toBe(0);
    ctx.run(1.5);
    expect(ctx.log.disposed).toBe(1);
    const frames = ctx.log.frames.length;
    ctx.run(1);
    expect(ctx.log.frames).toHaveLength(frames);
  });

  test('an opponent who leaves stops them, and they go with the screen', () => {
    const ctx = online();
    ctx.log.frames = [];
    ctx.otherEndpoint.leave();
    ctx.run(0.1);
    expect(ctx.log.frames.at(-1)).toEqual({ dt: 0, phase: 'over' });
    ctx.run(1);
    expect(ctx.log.disposed).toBe(1);
  });
});

describe('Tab', () => {
  afterEach(() => void vi.unstubAllGlobals());

  test('in a Match each press uses one power-up, holding it down does not repeat, and the focus never moves', () => {
    const ctx = withKeyboard(() => intoOnlineMatch());
    expect(ctx.tab()).toEqual({ movesFocus: false });
    expect(ctx.tab({ repeat: true })).toEqual({ movesFocus: false });
    expect(ctx.made[0].used).toBe(1);
    ctx.tab();
    expect(ctx.made[0].used).toBe(2);
  });

  test("it uses nothing while the opponent's signal is lost, until the Match resumes", () => {
    const ctx = withKeyboard(() => intoOnlineMatch());
    ctx.backend.drop(ctx.otherEndpoint);
    ctx.run(0.1);
    expect(ctx.tab()).toEqual({ movesFocus: false });
    ctx.backend.reconnect(ctx.otherEndpoint);
    ctx.run(1);
    ctx.tab();
    expect(ctx.made[0].used).toBe(0);
    ctx.run(RESUME_SECONDS);
    ctx.tab();
    expect(ctx.made[0].used).toBe(1);
  });

  test('it uses nothing during the ending, nor on the end screen', () => {
    const ctx = withKeyboard(() => intoOnlineMatch());
    ctx.made[0].status = 'lost';
    ctx.run(0.1);
    expect(ctx.tab()).toEqual({ movesFocus: false });
    ctx.run(8);
    ctx.tab();
    expect(ctx.made[0].used).toBe(0);
  });

  test('on the other screens it still goes to the screen (the menu changes language)', () => {
    const ctx = withKeyboard(() => setup());
    const onKey = vi.spyOn(blankScreen, 'onKey');
    ctx.tab();
    expect(onKey).toHaveBeenCalledOnce();
    onKey.mockRestore();
  });
});

describe('Practice with power-ups', () => {
  test('the session is told which kind of run it is; an online Match has none', () => {
    const ctx = setup();
    intoPracticeMatch(ctx, 'powerUps');
    expect(ctx.made[0]).toMatchObject({ mode: 'practice', run: { kind: 'powerUps', wait: null } });
    const classic = setup();
    intoPracticeMatch(classic);
    expect(classic.made[0].run).toMatchObject({ kind: 'classic' });
    expect(intoOnlineMatch().made[0].run).toBeNull();
  });

  test('a won run plays the Win ending, a lost one the Lose ending', () => {
    const won = setup();
    intoPracticeMatch(won, 'powerUps');
    won.made[0].status = 'won';
    expect(won.run(1).filter((e) => e.type === 'enemyDestroyed')).toHaveLength(1);
    expect(won.view.ending).toMatchObject({ enemyVisible: false });
    won.run(1);
    expect(won.host.screenShown).toBe('end');

    const lost = setup();
    intoPracticeMatch(lost, 'powerUps');
    lost.made[0].status = 'lost';
    lost.run(2);
    expect(lost.view.ending?.dim).toBeCloseTo(endingFrame('lost', 2).dim, 5);
  });

  test('words landing together sound once, as in an online Match; Classic is heard as it is', () => {
    const heard = (kind: PracticeKind) => {
      const { log, sink } = fakeSounds();
      const ctx = setup(sink);
      intoPracticeMatch(ctx, kind);
      ctx.made[0].next = [{ type: 'lifeLost' }, { type: 'lifeLost' }];
      ctx.run(0.05);
      return log.events.length;
    };
    expect([heard('powerUps'), heard('classic')]).toEqual([1, 2]);
  });
});

describe('Keys and the notes over Practice', () => {
  afterEach(() => void vi.unstubAllGlobals());

  test('Esc leaves to the menu, and nothing is typed there for a moment longer', () => {
    const ctx = withKeyboard(() => setup());
    intoPracticeMatch(ctx);
    expect(ctx.host.typing).toBe(true);
    ctx.press('Escape');
    expect(ctx.flow.state().screen).toBe('menu');
    ctx.run(0.4);
    expect(ctx.host.screenShown).toBe('menu');
    expect(ctx.made[0].disposed).toBe(true);
    expect(ctx.host.typing).toBe(false);
  });

  test('with a search open Esc goes back to it, and the waiting screen has its keys at once', () => {
    const ctx = withKeyboard(() => setup());
    const onKey = vi.spyOn(blankScreen, 'onKey');
    ctx.flow.choose('public');
    ctx.flow.confirm();
    ctx.run(0.4);
    intoPracticeMatch(ctx);
    ctx.press('Escape');
    ctx.run(0.4);
    expect(ctx.flow.state()).toMatchObject({ screen: 'waiting', phase: 'searching' });
    expect(ctx.host.typing).toBe(false);
    ctx.press('q');
    expect(onKey).toHaveBeenCalledOnce();
    onKey.mockRestore();
  });

  test('the search asked for before the run shows while playing; digits do nothing', () => {
    const ctx = withKeyboard(() => setup());
    ctx.flow.practise('classic', true);
    ctx.run(2.5);
    expect(overlayText(ctx.view)).toContain('SEARCHING FOR AN OPPONENT');
    const alone = withKeyboard(() => setup());
    intoPracticeMatch(alone, 'powerUps');
    alone.press('1');
    expect(alone.flow.state()).toMatchObject({ screen: 'match', run: { wait: null } });
    expect(overlayText(alone.view)).not.toContain('OPPONENT');
  });

  test('in the TV gap and during the ending they do nothing, and the notes are hidden', () => {
    const ctx = withKeyboard(() => setup());
    ctx.flow.practise('classic');
    ctx.run(1);
    ctx.press('Escape');
    ctx.press('1');
    expect(ctx.flow.state()).toMatchObject({ screen: 'starting', run: { wait: null } });
    ctx.run(1.1);
    expect(overlayText(ctx.view)).toContain('[ESC]');
    ctx.made[0].status = 'lost';
    ctx.run(1);
    ctx.press('Escape');
    ctx.press('1');
    expect(ctx.flow.state()).toMatchObject({ screen: 'end', run: { wait: null } });
    expect(overlayText(ctx.view)).toBe('');
  });

  test('in an online Match they do nothing, and there are no notes', () => {
    const ctx = withKeyboard(() => intoOnlineMatch());
    ctx.press('Escape');
    ctx.press('1');
    ctx.run(1);
    expect(ctx.flow.state()).toMatchObject({ screen: 'match', mode: 'versus' });
    expect(overlayText(ctx.view)).toBe('');
  });
});

describe('An opponent is found while practising', () => {
  afterEach(() => void vi.unstubAllGlobals());

  /** Practising with a Public search open. */
  const practising = () => {
    const ctx = withKeyboard(() => setup());
    ctx.flow.choose('public');
    ctx.flow.confirm();
    ctx.run(0.4);
    ctx.flow.practise('powerUps');
    return ctx;
  };
  type Ctx = ReturnType<typeof practising>;
  const lose = (after: number) => (ctx: Ctx) => {
    ctx.run(2.1);
    ctx.made[0].status = 'lost';
    ctx.run(after);
  };
  const stages: [string, (ctx: Ctx) => void][] = [
    ['the TV going off', (ctx) => ctx.run(0.1)],
    ['the black of the TV gap', (ctx) => ctx.run(0.8)],
    ['the TV coming back on', (ctx) => ctx.run(1.6)],
    ['playing', (ctx) => ctx.run(3)],
    ['the ending', lose(1)],
    ['the ending, its TV going off', lose(5.4)],
    ['the ending, its TV off', lose(6)],
    ['the result', lose(8)],
  ];

  test.each(stages)('during %s: the Countdown is on screen at once, and the Match gets its own session', (_name, stage) => {
    const ctx = practising();
    stage(ctx);
    const before = [...ctx.made];
    const other = new ScreenFlow(ctx.backend.connect());
    other.choose('public');
    other.confirm(); // matched and connected in the same moment
    expect(ctx.flow.state()).toMatchObject({ screen: 'countdown', secondsLeft: 5 });

    ctx.run(0.35);
    expect(ctx.host.screenShown).toBe('countdown');
    expect(ctx.view.screenDraw).not.toBeNull();
    expect(ctx.view.ending).toBeNull();
    expect(before.every((m) => m.disposed)).toBe(true);

    ctx.run(5 + 1.8);
    expect(ctx.made).toHaveLength(before.length + 1);
    expect(ctx.made.at(-1)).toMatchObject({ mode: 'versus', run: null, started: true, disposed: false });
  });

  test.each(stages)('during %s: connecting first, or an error, is shown at once too', (_name, stage) => {
    const connecting = practising();
    stage(connecting);
    connecting.endpoint.deliver({ type: 'matched' });
    connecting.run(0.35);
    expect(connecting.host.screenShown).toBe('waiting');
    connecting.endpoint.deliver({ type: 'connected' });
    connecting.run(0.35);
    expect(connecting.host.screenShown).toBe('countdown');

    const failed = practising();
    stage(failed);
    failed.endpoint.deliver({ type: 'connectFailed' });
    failed.run(0.35);
    expect(failed.host.screenShown).toBe('error');
    expect(failed.view.ending).toBeNull();
  });

  test('the power-ups of the run go with it', () => {
    let disposed = 0;
    const ctx = setup(undefined, () => ({ update: (s) => s, dispose: () => void disposed++ }));
    ctx.flow.choose('public');
    ctx.flow.confirm();
    ctx.run(0.4);
    intoPracticeMatch(ctx, 'powerUps');
    ctx.endpoint.deliver({ type: 'matched' });
    ctx.run(0.35);
    expect(disposed).toBe(1);
  });

  test('the player was in the middle of a word: for 2 s no key reaches the new screen', () => {
    const onKey = vi.spyOn(blankScreen, 'onKey');
    const ctx = practising();
    ctx.run(3);
    ctx.endpoint.deliver({ type: 'matched' });
    ctx.press('q'); // before the next frame
    ctx.run(1.9);
    expect(ctx.host.screenShown).toBe('waiting');
    expect(ctx.host.typing).toBe(true);
    ctx.press('q');
    ctx.press('Escape');
    expect(onKey).not.toHaveBeenCalled();

    ctx.run(0.2);
    expect(ctx.host.typing).toBe(false);
    ctx.press('q');
    expect(onKey).toHaveBeenCalledOnce();
    onKey.mockRestore();
  });

  test('an opponent found on the waiting screen itself changes nothing about the keys', () => {
    const ctx = withKeyboard(() => setup());
    ctx.flow.choose('public');
    ctx.flow.confirm();
    ctx.run(0.4);
    ctx.endpoint.deliver({ type: 'matched' });
    ctx.run(0.1);
    expect(ctx.host.typing).toBe(false);
  });
});
