// A simple computer opponent for the dev page (`/sandbox/powerups.html`) and tests. It types letter by letter at a set speed, so power-ups that
// slow a player down slow it down too (`botSlowdown`).
import type { Arena, Side } from './Arena';
import type { Bullet, PowerUp, PowerUpId } from './types';

export interface BotSettings {
  /** Words per minute (5 letters = 1 word). 0 = it does nothing. */
  wpm: number;
  /** Chance of a typo per word: it notices at the end and types the word again. */
  mistakes: number;
  usesPowerUps: boolean;
}

type Task = { kind: 'defend'; bullet: Bullet; word: string } | { kind: 'attack'; word: string };

export class Bot {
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
  ) {}

  update(dt: number) {
    if (this.arena.winner || this.settings.wpm <= 0) return;
    if (this.settings.usesPowerUps) this.usePowerUps(dt);
    if ((this.pause -= dt) > 0) return;
    if (this.task && !this.stillThere(this.task)) this.drop();
    this.task ??= this.choose();
    const task = this.task;
    if (!task) return;
    const slow = this.slowdown(task);
    if (!Number.isFinite(slow)) return this.drop();
    this.budget += (dt * this.settings.wpm * 5) / 60 / slow;
    const word = [...task.word];
    while (this.budget >= 1 && this.letters < word.length) {
      this.budget--;
      this.letters++;
      this.arena.type(this.side, word.slice(0, this.letters).join(''));
    }
    if (this.letters < word.length) return;
    this.letters = 0;
    if (this.arena.random() < this.settings.mistakes) return this.arena.type(this.side, ''); // typo: again
    this.arena.submit(this.side, task.word);
    this.drop();
    this.pause = 0.15 + this.arena.random() * 0.5;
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
    const perLetter = 60 / (this.settings.wpm * 5);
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
