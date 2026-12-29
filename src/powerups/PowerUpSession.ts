import type { GameSession, SessionStatus } from '../app/GameSession';
import { MatchSounds, heardOnce } from '../audio/matchSounds';
import type { TypingInput } from '../input/TypingInput';
import { matchPrefix } from '../utils/matchPrefix';
import { NOT_IDLE, type GameViewState, type ViewEvent } from '../view/GameViewState';
import type { WordList } from '../words/wordLists';
import { Arena, LIVES } from './Arena';
import { Bot, type BotSettings } from './Bot';
import type { PowerUpSource } from './PowerUpLayer';
import type { ArenaEvent, PowerUp } from './types';

export interface SessionOptions {
  list: WordList;
  powerUps: readonly PowerUp[];
  bot: BotSettings;
  play: (id: string) => void;
}

/**
 * The dev page's Match (/sandbox/powerups.html): me against the computer in one `Arena` with both sides here, no
 * network. It stands in for the online `MatchSession`; the drawing is the same `PowerUpLayer`.
 */
export class PowerUpSession implements GameSession, PowerUpSource {
  status: SessionStatus = 'idle';
  readonly arena: Arena;
  readonly bot: Bot;
  /** Esc: time stands still. */
  paused = false;
  private readonly sounds: MatchSounds;
  private readonly unsubs: (() => void)[] = [];
  private input?: TypingInput;
  /** A submit just happened: the next Typed word change is the input clearing, not a key press. */
  private justSubmitted = false;
  private events: ArenaEvent[] = [];
  private asked: string[] = [];

  constructor(private readonly o: SessionOptions) {
    this.arena = new Arena({ list: o.list, powerUps: o.powerUps });
    this.bot = new Bot(this.arena, this.arena.foe, o.bot, o.powerUps);
    this.sounds = new MatchSounds(o.play);
  }

  start() {
    this.status = 'running';
    window.addEventListener('keydown', this.onKey);
  }

  attachInput(input: TypingInput) {
    this.input = input;
    input.clear();
    this.unsubs.push(
      input.onChange((word) => this.onTyped(word)),
      input.onSubmit((word) => {
        this.justSubmitted = true;
        this.arena.submit(this.arena.me, word);
      }),
    );
  }

  update(dt: number): ViewEvent[] {
    if (!this.paused && this.status === 'running') {
      this.bot.update(dt);
      this.arena.update(dt);
      // A power-up cleared what I was typing (Scramble, Big Bang): empty the real text field too.
      if (this.input && this.input.typedWord !== this.arena.me.typed) this.input.clear();
    }
    this.drain();
    const { winner, me } = this.arena;
    if (winner && this.status === 'running') {
      this.status = winner === me ? 'won' : 'lost';
      this.input?.setEnabled(false);
    }
    const events = this.events.flatMap((e) => this.toView(e));
    this.sounds.events(heardOnce(events, this.status !== 'running'));
    return events;
  }

  takeArenaEvents() {
    this.drain();
    return this.events.splice(0);
  }

  takeSounds() {
    this.drain();
    return this.asked.splice(0);
  }

  usePowerUp() {
    if (!this.paused && this.status === 'running') this.arena.useNext(this.arena.me);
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

  dispose() {
    this.unsubs.forEach((u) => u());
    window.removeEventListener('keydown', this.onKey);
    this.status = 'idle';
  }

  // ---- internals ----

  private drain() {
    const { events, sounds } = this.arena.drain();
    this.events.push(...events);
    this.asked.push(...sounds);
  }

  private readonly onKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      if (!e.repeat) this.usePowerUp();
    }
    if (e.key === 'Escape') this.paused = !this.paused;
  };

  private onTyped(word: string) {
    const { me } = this.arena;
    const was = [...me.typed].length;
    const now = [...word].length;
    this.arena.type(me, word);
    if (this.justSubmitted) return void (this.justSubmitted = false);
    if (now === was - 1) this.sounds.key({ kind: 'backspace' });
    if (now !== was + 1) return;
    // An Attack word the player can't see must not give its letters away by sound.
    const hidden = this.o.powerUps.some((p) => p.hidesAttackWord?.(me));
    const targets = [...me.bullets.map((b) => b.word), ...(hidden ? [] : [me.attackWord])];
    this.sounds.key(targets.some((t) => matchPrefix(word, t) === now) ? { kind: 'match', index: now - 1 } : { kind: 'noMatch' });
  }

  private toView(e: ArenaEvent): ViewEvent[] {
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
      case 'over':
        return e.winner === this.arena.me ? [{ type: 'enemyDestroyed' }] : [];
      default:
        return [];
    }
  }
}
