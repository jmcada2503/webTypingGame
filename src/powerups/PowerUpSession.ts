import type { GameSession, SessionStatus } from '../app/GameSession';
import type { TypingInput } from '../input/TypingInput';
import type { MatchDetails, MatchStats } from '../match/MatchEngine';
import type { KeyPress } from '../match/types';
import type { PracticeResult } from '../practice/PracticeSession';
import { matchPrefix } from '../utils/matchPrefix';
import { NOT_IDLE, type GameViewState, type ViewEvent } from '../view/GameViewState';
import type { WordList } from '../words/wordLists';
import { Arena, LIVES } from './Arena';
import { Bot, type BotSettings } from './Bot';
import type { ComputerMatchEnd } from './computerLevel';
import type { PowerUpSource } from './PowerUpLayer';
import type { ArenaEvent, PowerUp } from './types';

export interface SessionOptions {
  list: WordList;
  powerUps: readonly PowerUp[];
  bot: BotSettings;
  /** Told once: when the Match is won or lost, or when it is left before that. */
  onOver?: (end: ComputerMatchEnd) => void;
  /** Called on each key press with what it did to the Typed word (for the key sounds). */
  onKey?: (key: KeyPress) => void;
  /** Returns a number in [0, 1). Default `Math.random`. */
  random?: () => number;
}

/** The same limits as the online Match's `MatchDetails`. */
const MAX_MISSED = 10;
const MAX_USED = 40;
/** Arena events kept for the drawing side; more than this and nobody is taking them. */
const MAX_ARENA_EVENTS = 1000;
/** Seconds after which a Match that is left still says how fast the player is. */
const KNOWN_AFTER = 15;
/** Letters per word for the words-per-minute number. */
const LETTERS_PER_WORD = 5;

/**
 * Practice with power-ups: a whole Match against the computer in one `Arena` with both sides here, no network. It stands
 * in for the online `MatchSession`; the drawing is the same `PowerUpLayer`. The dev page (/sandbox/powerups.html) runs it
 * too. Tab, pausing and the event sounds belong to whoever runs it.
 */
export class PowerUpSession implements GameSession, PowerUpSource {
  status: SessionStatus = 'idle';
  readonly arena: Arena;
  readonly bot: Bot;
  private held = false;
  private readonly unsubs: (() => void)[] = [];
  private input?: TypingInput;
  /** What the next `update` returns, and what the drawing side hasn't taken yet. */
  private pending: ViewEvent[] = [];
  private arenaEvents: ArenaEvent[] = [];
  private peakPace = 0;
  private readonly missed: string[] = [];
  private readonly used: string[] = [];

  constructor(private readonly o: SessionOptions) {
    this.arena = new Arena({ list: o.list, powerUps: o.powerUps, random: o.random });
    this.bot = new Bot(this.arena, this.arena.foe, o.bot, o.powerUps);
  }

  start() {
    this.status = 'running';
  }

  attachInput(input: TypingInput) {
    this.input = input;
    input.clear();
    this.unsubs.push(
      input.onChange((word) => this.onTyped(word)),
      input.onSubmit((word) => {
        if (this.status === 'running') this.arena.submit(this.arena.me, word);
      }),
    );
  }

  /** Time stands still while held (the dev page's pause). */
  hold(held: boolean) {
    this.held = held;
  }

  update(dt: number): ViewEvent[] {
    if (this.status === 'running' && !this.held) {
      this.bot.update(dt);
      this.arena.update(dt);
      this.peakPace = Math.max(this.peakPace, this.arena.me.pace);
    }
    this.settle();
    if (this.arena.winner) this.input?.setEnabled(false);
    else this.syncInput();
    return this.pending.splice(0);
  }

  takeArenaEvents() {
    this.settle();
    return this.arenaEvents.splice(0);
  }

  takeSounds() {
    return this.arena.drainSounds();
  }

  /** Tab: use the next power-up held. */
  usePowerUp() {
    if (this.status !== 'running' || this.held) return;
    this.arena.useNext(this.arena.me);
    this.settle();
    this.syncInput();
  }

  state(): GameViewState {
    const { me, foe } = this.arena;
    return {
      lives: me.lives,
      typedWord: me.typed,
      attackWord: me.attackWord,
      wordBullets: me.bullets.map((b) => ({ id: b.id, word: b.word, flight: Math.min(b.flight, 1) })),
      shots: foe.bullets.map((b) => ({ id: b.id, word: b.word, flight: Math.min(1, b.flight) })),
      enemyDamage: Math.min(1, (LIVES - Math.max(0, foe.lives)) * 0.4),
      pace: { player: me.pace, enemy: foe.pace },
      idle: NOT_IDLE,
    };
  }

  /** The counts so far, as in an online Match. */
  stats(): MatchStats {
    const s = this.arena.me.stats;
    return {
      elapsed: this.arena.time,
      correctWords: s.correctWords,
      correctLetters: s.correctLetters,
      wrongSubmits: s.wrong,
      bulletsDestroyed: s.destroyed,
      bulletsArrived: s.arrived,
      shotsFired: s.fired,
      shotsHit: s.hit,
      shotsDefended: s.defended,
    };
  }

  /** The same as a Classic run's. There is always an Attack word to type, so all of the Match is active time. */
  result(): PracticeResult {
    const s = this.stats();
    const submits = s.correctWords + s.wrongSubmits;
    const averagePace = s.elapsed > 0 ? s.correctLetters / s.elapsed : 0;
    return {
      survivedSeconds: s.elapsed,
      activeSeconds: s.elapsed,
      wordsTyped: s.correctWords,
      lettersTyped: s.correctLetters,
      wrongSubmits: s.wrongSubmits,
      accuracy: submits > 0 ? s.correctWords / submits : null,
      averagePace,
      peakPace: Math.max(this.peakPace, averagePace), // the live Pace trails the average early on
      wpm: (averagePace * 60) / LETTERS_PER_WORD,
      calibrationPace: null,
      startLevel: null,
      currentLevel: null,
    };
  }

  /** The words that got through, oldest first (for the metrics). */
  missedWords(): string[] {
    this.settle();
    return [...this.missed];
  }

  /** My power-ups: how many I won, and the ones I used, in order. */
  powerUps(): MatchDetails['powerUps'] {
    this.settle();
    return { won: this.arena.me.stats.won, used: [...this.used] };
  }

  dispose() {
    if (this.status === 'running') this.o.onOver?.({ won: null, averageWpm: this.arena.time >= KNOWN_AFTER ? this.result().wpm : null });
    this.unsubs.splice(0).forEach((u) => u());
    this.status = 'idle';
  }

  // ---- internals ----

  /** Take in what just happened in the arena, once: the view's events, the numbers, and the end of the Match. */
  private settle() {
    const { me, winner } = this.arena;
    const events = this.arena.drainEvents();
    for (const e of events) {
      this.pending.push(...this.viewEvents(e));
      if (e.type === 'used' && e.side === me && this.used.length < MAX_USED) this.used.push(e.id);
      if (e.type === 'arrived' && e.side === me && this.missed.length < MAX_MISSED) this.missed.push(e.bullet.word);
    }
    if (this.arenaEvents.length < MAX_ARENA_EVENTS) this.arenaEvents.push(...events);
    if (!winner || this.status !== 'running') return;
    this.status = winner === me ? 'won' : 'lost';
    this.o.onOver?.({ won: this.status === 'won', averageWpm: this.result().wpm });
    // Words landing together can take the last Life right after "last Life": that is the end, no alarm.
    if (this.status === 'lost') this.pending = this.pending.filter((e) => e.type !== 'lastLife');
  }

  private onTyped(word: string) {
    if (this.status !== 'running') return;
    const { me } = this.arena;
    const before = me.typed; // already '' when the field empties after a submit or a power-up: no key press then
    this.arena.type(me, word);
    const key = this.keyPress(before, word);
    if (key) this.o.onKey?.(key);
  }

  /** What changing the Typed word was, as a key press (null: not one letter added or removed). */
  private keyPress(before: string, word: string): KeyPress | null {
    const { me } = this.arena;
    const was = [...before].length;
    const now = [...word].length;
    if (now === was - 1) return { kind: 'backspace' };
    if (now !== was + 1) return null;
    // An Attack word the player can't see must not give its letters away by sound.
    const hidden = this.o.powerUps.some((p) => p.hidesAttackWord?.(me));
    const targets = [...me.bullets.map((b) => b.word), ...(hidden ? [] : [me.attackWord])];
    return targets.some((t) => matchPrefix(word, t) === now) ? { kind: 'match', index: now - 1 } : { kind: 'noMatch' };
  }

  /** A power-up cleared what I was typing (Scramble, Big Bang): empty the real text field too. */
  private syncInput() {
    if (this.status === 'running' && this.input?.typedWord && this.arena.me.typed === '') this.input.clear();
  }

  private viewEvents(e: ArenaEvent): ViewEvent[] {
    const mine = 'side' in e && e.side === this.arena.me;
    switch (e.type) {
      case 'fired':
        return mine ? [{ type: 'attackFired', id: e.bullet.id, word: e.bullet.word }] : [{ type: 'enemyFired', id: e.bullet.id }];
      case 'destroyed':
        return [{ type: mine ? 'wordBulletDestroyed' : 'shotDefended', id: e.bullet.id }];
      case 'arrived':
        return [{ type: mine ? 'wordBulletArrived' : 'shotHit', id: e.bullet.id }];
      case 'closeWarning':
        return mine ? [{ type: 'closeWarning', id: e.bullet.id }] : [];
      case 'lifeLost':
      case 'lastLife':
      case 'wrongSubmit':
        return mine ? [{ type: e.type }] : [];
      default:
        return []; // the Enemy ship's explosion is the ending's; the power-ups' moments: `takeArenaEvents`
    }
  }
}
