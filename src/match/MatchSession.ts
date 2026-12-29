import type { GameSession, SessionStatus } from '../app/GameSession';
import type { TypingInput } from '../input/TypingInput';
import type { GameViewState, ViewEvent } from '../view/GameViewState';
import type { MatchEngine } from './MatchEngine';
import type { MatchTransport } from './types';

/**
 * Plugs a `MatchEngine` into the app shell: the existing `TypingInput` feeds it what the player types and
 * submits, an optional `MatchTransport` carries events to and from the opponent (none in Practice), and
 * the engine's events and snapshot go out through the `GameSession` interface.
 */
export class MatchSession implements GameSession {
  private started = false;
  /** Emptying the input ourselves: not the player typing. */
  private clearing = false;
  private input?: TypingInput;
  private unsubs: (() => void)[] = [];

  constructor(
    private readonly engine: MatchEngine,
    private readonly transport?: MatchTransport,
  ) {
    if (transport) this.unsubs.push(transport.onEvent((event) => this.engine.receive(event)));
  }

  get status(): SessionStatus {
    return this.started ? this.engine.status : 'idle';
  }

  /** How the Match went (for the end screens). */
  stats() {
    return this.engine.stats();
  }

  /** Lives left, peak Pace, missed words and my Shots (for the metrics). */
  details() {
    return this.engine.details();
  }

  /** Both sides of the Match, for drawing the power-ups; null when it has none (Practice). */
  get arena() {
    return this.engine.arena;
  }

  /** What happened in the arena since the last call, oldest first. */
  takeArenaEvents() {
    return this.engine.takeArenaEvents();
  }

  /** The power-up sounds asked for since the last call. */
  takeSounds() {
    return this.engine.takeSounds();
  }

  /** Tab: use the next power-up held. Nothing happens before the start, while held, or after the end. */
  usePowerUp() {
    if (!this.started) return;
    this.engine.usePowerUp();
    this.syncInput();
  }

  /** Hold or release the Match (the opponent's signal is lost or just back). */
  hold(held: boolean) {
    this.engine.hold(held);
  }

  start() {
    this.started = true;
  }

  dispose() {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.started = false;
  }

  attachInput(input: TypingInput) {
    this.input = input;
    this.unsubs.push(
      input.onChange((word) => this.clearing || this.engine.typed(word)),
      input.onSubmit((word) => this.engine.submit(word)),
    );
  }

  /** Practice: the game fires a Word bullet at the player. */
  spawnBullet(word: string, flightSeconds?: number) {
    this.engine.spawnBullet(word, flightSeconds);
  }

  update(dt: number): ViewEvent[] {
    const events = this.engine.update(dt);
    for (const event of this.engine.drainOutgoing()) this.transport?.send(event);
    if (this.engine.status !== 'running') this.input?.setEnabled(false); // the Match is over: stop taking input
    else this.syncInput();
    return events;
  }

  /** A power-up cleared what the player was typing (the word changed or is gone): empty the real input too. */
  private syncInput() {
    const { input } = this;
    if (!input || input.typedWord === '' || this.engine.state().typedWord !== '') return;
    this.clearing = true;
    input.clear();
    this.clearing = false;
  }

  state(): GameViewState {
    return this.engine.state();
  }
}
