// A simple computer opponent, for Practice with power-ups, the dev page (`/sandbox/powerups.html`) and tests. It types
// letter by letter at a set speed or one that follows the player's (`adapts`), so power-ups that slow a player down slow it
// down too (`botSlowdown`).
import type { Arena, Side } from './Arena';
import type { Bullet, PowerUp, PowerUpId } from './types';

export interface BotSettings {
  /** Words per minute (5 letters = 1 word). 0 = it does nothing. */
  wpm: number;
  /** Chance of a typo per word: it notices at the end and types the word again. */
  mistakes: number;
  usesPowerUps: boolean;
  /** `wpm` is then a guess of the other player's speed: it starts from there and follows them (`ADAPT`). */
  adapts?: boolean;
}

/**
 * How a computer that adapts picks its speed: it types at twice the player's average, a hard opponent at any level. What
 * gives the player a chance is that it is held back like a person: it reads, hesitates, makes typos, and the power-ups hurt it.
 */
export const ADAPT = {
  times: 2,
  /** Seconds before it starts to follow the player: until then they have typed too little. */
  after: 3,
  /** It covers about two thirds of the way to the player's present speed in this many seconds: at first it is only guessing. */
  guessing: 4,
  knowing: 15,
  /** Seconds it is guessing for. */
  guess: 20,
  /** Slowest and fastest (WPM). */
  min: 15,
  max: 220,
};

/** Something that makes typing harder (upside down, Ink...) hits it in the middle of a word: seconds it hesitates. */
const STARTLED = { min: 0.4, more: 0.6 };
/** Letters per word for words per minute, and seconds of the player's typing that count. */
const LETTERS_PER_WORD = 5;
const WINDOW = 10;

const toPace = (wpm: number) => (wpm * LETTERS_PER_WORD) / 60;
const toWpm = (pace: number) => (pace * 60) / LETTERS_PER_WORD;

/** The WPM to type at, against a player with this Pace (letters per second). */
const speedAgainst = (pace: number) => Math.min(ADAPT.max, Math.max(ADAPT.min, ADAPT.times * toWpm(pace)));

type Task = { kind: 'defend'; bullet: Bullet; word: string } | { kind: 'attack'; word: string };

export class Bot {
  /** The speed it types at now. */
  wpm: number;
  /** How fast it thinks the other player is (letters per second). */
  private level: number;
  /** How much slower than normal it was typing the current word. */
  private slow = 1;
  private task: Task | null = null;
  private letters = 0;
  private budget = 0;
  private pause = 1;
  private useIn = 0;
  private holding: PowerUpId | null = null;

  constructor(
    private readonly arena: Arena,
    private readonly side: Side,
    readonly settings: BotSettings,
    private readonly powerUps: readonly PowerUp[],
  ) {
    this.level = toPace(settings.wpm);
    this.wpm = settings.adapts ? speedAgainst(this.level) : settings.wpm;
  }

  /** The other player's speed as far as it can tell (WPM). */
  get playerWpm() {
    return toWpm(this.level);
  }

  update(dt: number) {
    this.adapt(dt);
    if (this.arena.winner || this.settings.wpm <= 0) return;
    if (this.settings.usesPowerUps) this.usePowerUps(dt);
    if ((this.pause -= dt) > 0) return;
    if (this.task && !this.stillThere(this.task)) this.drop();
    if (!this.task) {
      this.task = this.choose();
      this.slow = this.task ? this.slowdown(this.task) : 1;
    }
    const task = this.task;
    if (!task) return;
    const slow = this.slowdown(task);
    if (!Number.isFinite(slow)) return this.drop();
    if (slow > this.slow + 0.2) this.pause = STARTLED.min + this.arena.random() * STARTLED.more;
    this.slow = slow;
    if (this.pause > 0) return;
    this.budget += (dt * this.wpm * 5) / 60 / slow;
    const word = [...task.word];
    while (this.budget >= 1 && this.letters < word.length) {
      this.budget--;
      this.letters++;
      this.arena.type(this.side, word.slice(0, this.letters).join(''));
    }
    if (this.letters < word.length) return;
    this.letters = 0;
    if (this.arena.random() < this.settings.mistakes * slow) return this.arena.type(this.side, ''); // typo: again
    this.arena.submit(this.side, task.word);
    this.drop();
    this.pause = 0.15 + this.arena.random() * 0.5;
  }

  private adapt(dt: number) {
    const { wpm, adapts } = this.settings;
    if (!adapts) this.wpm = wpm; // the dev page changes it during a Match
    else {
      const { time } = this.arena;
      if (time >= ADAPT.after) {
        const letters = this.arena.other(this.side).words.reduce((n, w) => n + w.chars, 0);
        const seen = letters / Math.min(WINDOW, time);
        this.level += (seen - this.level) * (1 - Math.exp(-dt / (time < ADAPT.guess ? ADAPT.guessing : ADAPT.knowing)));
      }
      this.wpm = speedAgainst(this.level);
    }
  }

  private slowdown(task: Task) {
    return this.powerUps.reduce((s, p) => s * (p.botSlowdown?.(this.side, task, this.arena) ?? 1), 1);
  }

  /** The word it was typing is gone, or changed under its fingers (Scramble bomb). */
  private stillThere(task: Task) {
    if (task.kind === 'attack') return this.side.attackWord === task.word;
    return this.side.bullets.includes(task.bullet) && task.bullet.word === task.word;
  }

  private drop() {
    this.task = null;
    this.letters = 0;
    this.arena.type(this.side, '');
  }

  private choose(): Task | null {
    const { arena, side } = this;
    const perLetter = 60 / (this.wpm * 5);
    const next = [...side.bullets].sort((a, b) => arena.timeLeft(side, a) - arena.timeLeft(side, b))[0];
    const attack: Task = { kind: 'attack', word: side.attackWord };
    const canAttack = Number.isFinite(this.slowdown(attack));
    if (next) {
      const defend: Task = { kind: 'defend', bullet: next, word: next.word };
      const urgent = arena.timeLeft(side, next) < [...next.word].length * perLetter * this.slowdown(defend) * 1.8 + 2;
      if (urgent || !canAttack || next.glow || arena.random() < 0.35) return defend;
    }
    return canAttack ? attack : null;
  }

  private usePowerUps(dt: number) {
    const id = this.side.slots[0] ?? null;
    if (id !== this.holding) {
      this.holding = id;
      this.useIn = this.arena.needsRescue(this.side) ? 0.6 : 1.5 + this.arena.random() * 3; // in trouble: at once
    }
    if (!id || (this.useIn -= dt) > 0) return;
    if (this.arena.powerUp(id).botWants?.(this.side, this.arena.other(this.side), this.arena) ?? true) {
      this.arena.useNext(this.side);
      this.holding = null;
    } else this.useIn = 0.5;
  }
}
