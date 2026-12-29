import type { GameSession, SessionStatus } from '../app/GameSession';
import { heardOnce } from '../audio/matchSounds';
import type { ScreenFlow } from '../flow/ScreenFlow';
import { runOf, type FlowState, type PlayMode, type PracticeRun } from '../flow/types';
import type { TypingInput } from '../input/TypingInput';
import type { TextGrid } from '../render/AsciiRenderer';
import { SCREEN_TRANSITION } from '../render/ScreenFilters';
import type { GameView } from '../view/GameView';
import { NOT_IDLE, type GameViewState, type ViewEvent } from '../view/GameViewState';
import { GO_SECONDS, goFlash } from './content';
import { bigNumber } from './countdownScreen';
import { ENDINGS, endingFrame, endingMoments, rematchClockStart, type EndingResult } from './endings';
import { practiceOverlay } from './practiceOverlay';
import type { ScreenSet } from './Screen';
import { GLITCH, ScreenTransition, type ScreenId, transitionFor, visualOf } from './ScreenTransition';

/** What the game scene shows when no Match is feeding it (the TV gap before the Match). */
const IDLE_STATE: GameViewState = { lives: 3, typedWord: '', attackWord: '', wordBullets: [], shots: [], enemyDamage: 0, pace: { player: 0, enemy: 0 }, idle: NOT_IDLE };

/** Creates the session that plays one Match (`run` null) or Practice run. Online play and each kind of Practice bring their own. */
export type CreateMatch = (mode: PlayMode, run: PracticeRun | null) => GameSession;

/** A player pulled out of Practice is in the middle of a word: for this long no key reaches the new screen. */
const QUIET_SECONDS = 2;

/** `held`: the opponent's signal is lost or just back, time stands still. `over`: its ending plays, or they left. */
export type MatchPhase = 'playing' | 'held' | 'over';

/** What the power-ups draw and play over one Match (`PowerUpLayer`). */
export interface MatchLayer {
  /**
   * Every frame the Match is on screen, after its own update: returns `state` with the power-ups' looks. `dt` is 0 while
   * time stands still.
   */
  update(state: GameViewState, dt: number, phase: MatchPhase): GameViewState;
  dispose(): void;
}

/** Makes the layer for a Match that just began; null when it has no power-ups (Classic Practice). */
export type CreateLayer = (match: GameSession) => MatchLayer | null;

/** What the host tells the sounds while a Match or Practice run is going. */
export interface MatchSoundSink {
  events(events: readonly ViewEvent[]): void;
  frame(state: GameViewState): void;
}

/** Where a Practice run goes when an opponent is found or its search fails; the player's own ways out lead elsewhere. */
const stoppedByNetwork = (s: FlowState) => (s.screen === 'waiting' && s.phase === 'connecting') || s.screen === 'countdown' || s.screen === 'error' || s.screen === 'opponentLeft';

/**
 * Runs the app: it advances the `ScreenFlow`, draws the screen the flow is on, plays the screen-change effect
 * when the screen changes, and locks input while the effect runs. It is a `GameSession`, so the existing
 * `AppShell` mounts it and drives the frame loop. On the Match screen it runs a Match session (from
 * `createMatch`) and hands its events and snapshot to the game scene; when that session ends it tells the flow.
 */
export class ScreenHost implements GameSession {
  status: SessionStatus = 'running';
  private readonly transition = new ScreenTransition();
  /** The flow state the drawn screen belongs to, and which screen is drawn. It lags the flow during an effect. */
  private shown: FlowState;
  private displayed: ScreenId;
  private screenTime = 0;
  private input?: TypingInput;
  private inputOn = true;
  /** The running Match, and how long since it began (for the GO flash). */
  private match: GameSession | null = null;
  private matchTime = 0;
  /** The running Match's power-ups, and the snapshot they made this frame. */
  private layer: MatchLayer | null = null;
  private layerState: GameViewState | null = null;
  /** The GO flash is showing over the Match scene. */
  private goOn = false;
  /** The link effect now playing, as a key (status and loss count), and how long it has been on. */
  private linkFxKey = '';
  private linkFxT = 0;
  /** Seconds until the Rematch clock may start, counted from the result (null: not holding). */
  private rematchHoldLeft: number | null = null;
  /** A Match or Practice run just ended: its ending scene plays (`t` seconds in) before the screen changes. */
  private ending: { result: EndingResult; t: number; started: boolean } | null = null;
  /** The flow was in a Practice run last frame, and the quiet seconds left since an opponent (or an error) stopped one. */
  private practising = false;
  private quietLeft = 0;

  constructor(
    private readonly view: GameView,
    private readonly flow: ScreenFlow,
    private readonly screens: ScreenSet,
    private readonly createMatch: CreateMatch,
    /** Hears the running Match: its events, and its state each frame. */
    private readonly sounds: MatchSoundSink | null = null,
    private readonly createLayer: CreateLayer = () => null,
  ) {
    this.shown = flow.state();
    this.displayed = visualOf(this.shown);
    this.screens[this.displayed].enter?.(this.shown);
    this.applyView();
  }

  /** The screen on view (it lags the flow while a screen-change effect or an ending plays). */
  get screenShown(): ScreenId {
    return this.displayed;
  }

  /** Letters are being typed (or were, a moment ago): they are not shortcuts now. */
  get typing(): boolean {
    return this.displayed === 'match' || this.quietLeft > 0;
  }

  start() {
    window.addEventListener('keydown', this.onKey);
  }

  dispose() {
    window.removeEventListener('keydown', this.onKey);
    this.endSession();
  }

  attachInput(input: TypingInput) {
    this.input = input;
    this.input.setEnabled(this.inputOn);
    this.syncInput();
  }

  update(dt: number): ViewEvent[] {
    if (this.rematchHoldLeft !== null && (this.rematchHoldLeft -= dt) <= 0) {
      this.rematchHoldLeft = null;
      this.flow.holdRematch(false);
    }
    this.flow.update(dt);
    this.transition.update(dt);
    this.screenTime += dt;
    this.quietLeft = Math.max(0, this.quietLeft - dt);
    const next = this.flow.state();
    if (this.practising && stoppedByNetwork(next)) {
      // The Countdown may be running already: no waiting for the TV gap or the ending to finish.
      this.quietLeft = QUIET_SECONDS;
      this.transition.cut(GLITCH, () => this.swap());
    }
    this.practising = runOf(next) !== null;
    if (!this.transition.active && !this.ending) {
      const change = transitionFor(this.shown, next);
      if (change) this.transition.start(change.effect, change.hold, () => this.swap());
      else this.shown = next;
    }
    SCREEN_TRANSITION.mode = this.transition.mode;
    SCREEN_TRANSITION.level = this.transition.level;
    this.tickLinkFx(dt);
    const events = [...this.runMatch(dt), ...this.tickEnding(dt)];
    this.updateLayer(dt);
    this.syncInput();
    return events;
  }

  state(): GameViewState {
    const base = this.displayed === 'match' && this.match ? (this.layerState ?? this.match.state()) : IDLE_STATE;
    if (!this.ending) return base;
    // The ending's effect on what the view is told: Peace keeps the Idle nudge's PEACE!! label up and the stars race, Lose slows the stars.
    const f = endingFrame(this.ending.result, this.ending.t);
    const pace = f.pace ?? base.pace.player * f.paceScale;
    const idle = this.ending.result === 'peace' ? { nudging: false, opponentIdle: false, peaceIn: 0 } : base.idle;
    return { ...base, idle, pace: { player: pace, enemy: f.pace ?? base.pace.enemy * f.paceScale } };
  }

  /** Tell the view how the opponent's link is doing: the reconnecting animation, the back-countdown, or nothing. */
  private tickLinkFx(dt: number) {
    const s = this.flow.state();
    const link = s.screen === 'match' ? s.link : { status: 'ok' as const };
    const key = link.status === 'away' ? `away${link.losses}` : link.status;
    if (key !== this.linkFxKey) {
      this.linkFxKey = key;
      this.linkFxT = 0;
    } else this.linkFxT += dt;
    this.view.setLinkFx(link.status === 'away' ? { kind: 'away', t: this.linkFxT, secondsLeft: link.secondsLeft, losses: link.losses } : link.status === 'back' ? { kind: 'back', secondsLeft: link.secondsLeft } : null);
  }

  /** The ending scene of a Win / Lose / Peace: apply it, play its one-off moments, then change screen. */
  private tickEnding(dt: number): ViewEvent[] {
    const ending = this.ending;
    if (!ending) return [];
    const from = ending.t;
    ending.t += dt;
    const events: ViewEvent[] = endingMoments(ending.result, from, ending.t).map(() => ({ type: 'enemyDestroyed' }));
    const plan = ENDINGS[ending.result];
    if (ending.t >= plan.sceneSeconds && !ending.started && !this.transition.active) {
      ending.started = true;
      this.transition.start(plan.effect, plan.hold, () => this.swap());
    } else if (!ending.started) this.view.setEnding(endingFrame(ending.result, ending.t));
    return events;
  }

  /** The Match: create its session when the flow enters the Match, feed it, and report when it ends. */
  private runMatch(dt: number): ViewEvent[] {
    const s = this.flow.state();
    if (s.screen !== 'match') return [];
    const run = runOf(s);
    if (!this.match) this.beginMatch(s.mode, run);
    const match = this.match!;
    match.hold?.(s.link.status !== 'ok'); // the opponent's signal is lost, or the resume countdown runs
    let events: ViewEvent[] = [];
    if (match.status === 'running') {
      this.matchTime += dt;
      if (this.goOn && this.matchTime >= GO_SECONDS) {
        this.goOn = false;
        this.view.setOverlay(null);
      }
      events = match.update(dt);
      this.sounds?.events(run?.kind !== 'classic' ? heardOnce(events, match.status !== 'running') : events);
      this.sounds?.frame(match.state());
    }
    // Re-read: the session may have ended during that update. The flow ignores a result it already has.
    const status: SessionStatus = match.status;
    if (status === 'won' || status === 'lost' || status === 'peace') this.finishMatch(status);
    return events;
  }

  /** The power-ups go on as long as the Match is on screen: while it runs, while it is held, and during its ending. */
  private updateLayer(dt: number) {
    if (!this.layer || !this.match) return;
    const s = this.flow.state();
    const phase: MatchPhase = s.screen !== 'match' || this.ending ? 'over' : s.link.status === 'ok' ? 'playing' : 'held';
    const still = phase === 'held' || (phase === 'over' && !this.ending); // an opponent who left stops everything
    this.layerState = this.layer.update(this.match.state(), still ? 0 : dt, phase);
  }

  /** Dev keys: end the running Match with this result, as if the session had. */
  endMatch(result: EndingResult) {
    this.finishMatch(result);
  }

  private finishMatch(result: EndingResult) {
    if (this.ending) return;
    this.flow.matchEnded(result);
    const after = this.flow.state();
    const online = after.screen === 'end' && this.shown.screen === 'match' && this.shown.mode === 'versus';
    this.flow.holdRematch(online); // its clocks start together on both sides, see rematchClockStart
    this.rematchHoldLeft = online ? rematchClockStart(result) : null;
    // The scene plays its ending before the end screen. Classic Practice only ends when the last Life goes: the Lose ending.
    if (after.screen === 'end' && this.shown.screen === 'match') {
      const shownResult = after.result === 'practiceOver' ? 'lost' : after.result;
      this.ending = { result: shownResult, t: 0, started: false };
      this.view.setEnding(endingFrame(shownResult, 0));
    }
  }

  private beginMatch(mode: PlayMode, run: PracticeRun | null) {
    const match = this.createMatch(mode, run);
    if (this.input) match.attachInput(this.input);
    match.start();
    this.match = match;
    this.layer = this.createLayer(match);
    this.matchTime = 0;
    this.goOn = mode === 'versus'; // GO ends a Countdown; Practice has none
    this.applyView();
  }

  private endSession() {
    this.layer?.dispose();
    this.layer = null;
    this.layerState = null;
    this.match?.dispose();
    this.match = null;
    this.goOn = false;
  }

  /** The picture is hidden: switch to the screen the flow is on now. */
  private swap() {
    this.shown = this.flow.state();
    this.displayed = visualOf(this.shown);
    this.screenTime = 0;
    this.ending = null;
    this.view.setEnding(null);
    if (this.displayed !== 'match') this.endSession();
    this.screens[this.displayed].enter?.(this.shown);
    this.applyView();
  }

  private applyView() {
    const screen = this.screens[this.displayed];
    if (this.displayed === 'match') {
      this.view.setScreen(null);
      // GO flashes over the scene for the first moments of the Match; Practice has its notes.
      this.view.setOverlay(this.goOn ? (text) => this.drawGo(text) : this.practising ? (text) => this.drawNotes(text) : null);
    } else {
      this.view.setOverlay(null);
      this.view.setScreen((text) => screen.draw(text, this.screenTime, this.shown));
    }
  }

  private drawGo(text: TextGrid) {
    if (goFlash(this.matchTime)) bigNumber(text, 'GO', 11, 13, 'green');
  }

  /** Only while the run goes on: not in the TV gap, during the ending, nor once it was left. */
  private drawNotes(text: TextGrid) {
    const s = this.flow.state();
    const run = runOf(s);
    if (s.screen === 'match' && run) practiceOverlay(text, this.matchTime, run.wait);
  }

  /** Typing is only for the Match: elsewhere the hidden field is switched off so letters don't pile up in it. */
  private syncInput() {
    const held = this.shown.screen === 'match' && this.shown.link.status !== 'ok';
    const on = this.displayed === 'match' && !this.transition.active && !held && this.match?.status === 'running';
    if (on !== this.inputOn) {
      this.inputOn = on;
      this.input?.setEnabled(on);
    }
  }

  private readonly onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Tab') e.preventDefault();
    if (this.transition.active) return;
    if (this.displayed === 'match') {
      // Tab is for whoever can type now: not while the Match is held, nor once it is over. Once per press.
      if (e.repeat) return;
      if (e.key === 'Tab' && this.inputOn) this.match?.usePowerUp?.();
      // Practice only (the flow ignores it in an online Match), and not during its ending.
      if (e.key === 'Escape' && this.flow.state().screen === 'match') this.flow.leavePractice();
      return;
    }
    if (this.quietLeft > 0) return;
    this.screens[this.displayed].onKey?.(e, this.shown);
  };
}
