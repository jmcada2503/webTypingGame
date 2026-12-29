import { Arena } from '../powerups/Arena';
import type { ArenaEvent } from '../powerups/types';
import { matchPrefix } from '../utils/matchPrefix';
import type { GameViewState, IdleViewState, ViewEvent } from '../view/GameViewState';
import { flightAt } from './flight';
import { readNetEvent } from './readNetEvent';
import type { KeyPress, MatchConfig, MatchStatus, NetEvent } from './types';

export { flightAt, MATCH_FLIGHT } from './flight';

const STARTING_LIVES = 3;
/** Each Life the opponent lost adds this much Enemy ship damage (0..1, capped at 1). */
const DAMAGE_PER_LIFE = 0.4;
/** Seconds without typing before the player gets an attention nudge. */
const NUDGE_AFTER = 5;
/** Both players Idle for longer than this (seconds) ends the Match in Peace. */
const PEACE_AFTER = 10;
/** How often (seconds) a versus Match reports Idle time and Pace to the opponent. */
const PRESENCE_EVERY = 2;
/**
 * Typing after a pause at least this long (s) is reported to the opponent at once, not on the next tick. Their estimate
 * of my Idle time can only wrongly reach NUDGE_AFTER if the pause was NUDGE_AFTER - PRESENCE_EVERY (3 s) or more;
 * 1 s less leaves room for network delay. Shorter pauses send nothing extra.
 */
const ACTIVE_REPORT_AFTER = NUDGE_AFTER - PRESENCE_EVERY - 1;

/** Counters for the results screen and the Match report. */
export interface MatchStats {
  /** Match time in seconds. */
  elapsed: number;
  /** Right submits (Word bullets and Attack words). A word with a shell is typed twice, so it counts twice. */
  correctWords: number;
  correctLetters: number;
  wrongSubmits: number;
  /** Word bullets I destroyed by typing them. The ones a power-up destroyed, stopped or turned back are in neither count. */
  bulletsDestroyed: number;
  /** Word bullets that landed on me (a Giant word is one). */
  bulletsArrived: number;
  /** Words I sent at the opponent: three for a Triple shot, and one for each word a power-up sent or turned back. */
  shotsFired: number;
  /** Of those, the ones that landed and the ones the opponent typed; the rest were stopped, destroyed or turned back by a power-up, or were still flying. */
  shotsHit: number;
  shotsDefended: number;
}

/** What the metrics keep about a Match beyond the counts. */
export interface MatchDetails {
  lives: number;
  /** Highest Pace reached (letters per second). */
  peakPace: number;
  /** Words of the Word bullets that reached me, oldest first (at most the first 10). */
  missed: string[];
  /**
   * My Shots: index, word, Match time fired, and how each ended (`flying` = still in the air at the end, or a power-up
   * stopped it). A Triple shot is one: `hit` if any of its words landed, `defended` if all of them were typed.
   */
  attacks: { i: number; w: string; t: number; o: 'hit' | 'defended' | 'flying' }[];
  /** Power-ups won (the ones dropped because both slots were full included) and used, in order (at most the first 40). */
  powerUps: { won: number; used: string[] };
}

const MAX_MISSED = 10;
const MAX_ATTACKS = 120;
const MAX_USED = 40;
/** Arena events kept for the drawing side; more than this and nobody is taking them. */
const MAX_ARENA_EVENTS = 1000;

/**
 * The rules of one Match, with no DOM and no network. Time moves only through `update(dt)`.
 * Output: `ViewEvent`s from `update`, a `GameViewState` snapshot from `state()`, and `NetEvent`s for the
 * opponent from `drainOutgoing()`; the opponent's events come in through `receive()`.
 *
 * The words, Lives and power-ups are in the `Arena`; this adds what belongs to a Match between two people: Idle, Peace,
 * the presence reports, holding, and the numbers for the end screen and the metrics.
 */
export class MatchEngine {
  status: MatchStatus = 'running';
  private readonly fight: Arena;
  private held = false;
  private pending: ViewEvent[] = [];
  private arenaEvents: ArenaEvent[] = [];
  /** A submit just happened: the next Typed word change is the input clearing, not a key press. */
  private justSubmitted = false;
  private outbox: NetEvent[] = [];
  private lastActivityAt = 0;
  private nudged = false;
  /** The opponent's last report of how long they had been Idle, and the Match time it arrived (none yet = active). */
  private opponentIdle: { idleFor: number; at: number } | null = null;
  private nextPresenceAt = PRESENCE_EVERY;
  private peakPace = 0;
  private missed: string[] = [];
  private attacks: MatchDetails['attacks'] = [];
  /** Words of each of my Shots the opponent hasn't typed yet. */
  private readonly untyped = new Map<number, number>();
  private readonly usedPowerUps: string[] = [];

  constructor(private readonly config: MatchConfig) {
    const { powerUps, flightRamp: ramp } = config;
    this.fight = new Arena({
      list: powerUps?.list,
      powerUps: powerUps?.items ?? [],
      random: powerUps?.random,
      flightSeconds: (time, to) => (ramp ? flightAt(ramp, time) : to === 'me' ? config.bulletFlightSeconds : config.shotFlightSeconds),
      online: {
        attackWords: config.mode === 'versus' ? config.attackWords : null,
        startIndex: config.startIndex,
        send: (event) => this.outbox.push(event),
      },
    });
  }

  /** Both sides of the Match, for drawing the power-ups; null when it has none (Practice). */
  get arena(): Arena | null {
    return this.config.powerUps ? this.fight : null;
  }

  /** Practice: the game fires a Word bullet at the player; `flightSeconds` defaults to the config's. */
  spawnBullet(word: string, flightSeconds?: number) {
    if (this.status !== 'running') return;
    this.fight.sendBullet(this.fight.me, flightSeconds === undefined ? { word } : { word, flightSeconds });
    this.settle();
  }

  /** The Typed word changed (a letter or Backspace): the player is active. */
  typed(word: string) {
    if (this.status !== 'running') return;
    const before = this.fight.me.typed;
    this.fight.type(this.fight.me, word);
    this.activity();
    if (this.justSubmitted) this.justSubmitted = false; // the input clearing itself after a submit
    else {
      const key = this.keyPress(before, word);
      if (key) this.config.onKey?.(key);
    }
  }

  /** The player submitted a word (Space or Enter). Defending comes first: a Word bullet, else the Attack word. */
  submit(word: string) {
    if (this.status !== 'running') return;
    this.activity();
    this.justSubmitted = true;
    const { me, foe } = this.fight;
    const shot = { i: me.attackIndex, w: me.attackWord };
    const flying = foe.bullets.length;
    this.fight.submit(me, word);
    if (me.attackIndex !== shot.i) {
      this.untyped.set(shot.i, foe.bullets.length - flying);
      if (this.attacks.length < MAX_ATTACKS) this.attacks.push({ ...shot, t: Math.round(this.fight.time * 1000) / 1000, o: 'flying' });
    }
    this.settle();
  }

  /** Tab: use the next power-up held. Does nothing with none held, nor while the Match is held or over. */
  usePowerUp() {
    // With nothing to use, Tab isn't playing: it must not keep an Idle player active.
    if (this.status !== 'running' || this.held || this.fight.me.slots.length === 0) return;
    this.activity();
    this.fight.useNext(this.fight.me);
    this.settle();
  }

  /** An event from the opponent. Whatever isn't a proper one is ignored. */
  receive(raw: NetEvent) {
    if (this.status !== 'running') return;
    const event = readNetEvent(raw, this.config.verifyShot ? 'any' : 'wellFormed');
    if (!event) return;
    if (event.type === 'presence') {
      this.opponentIdle = { idleFor: event.idleFor, at: this.fight.time };
      this.fight.foe.pace = event.pace;
    } else if (event.type === 'peace') this.endInPeace(false);
    else if (event.type !== 'shot' || (this.config.verifyShot?.(event, this.fight.time) ?? true)) {
      this.fight.receive(event);
      this.settle();
    }
  }

  /** Events for the opponent, oldest first; clears the queue. */
  drainOutgoing(): NetEvent[] {
    const out = this.outbox;
    this.outbox = [];
    return out;
  }

  /** The arena's events since the last call, oldest first (always empty without power-ups). */
  takeArenaEvents(): ArenaEvent[] {
    const out = this.arenaEvents;
    this.arenaEvents = [];
    return out;
  }

  /** The power-up sounds asked for since the last call. */
  takeSounds(): string[] {
    return this.fight.drainSounds();
  }

  /** Hold or release the Match: while held time stands still (the opponent's signal is lost or just back). */
  hold(held: boolean) {
    this.held = held;
  }

  update(dt: number): ViewEvent[] {
    if (this.status !== 'running' || this.held) return this.flush(); // over or held: only deliver what is still pending
    this.fight.update(dt);
    this.settle();
    this.peakPace = Math.max(this.peakPace, this.fight.me.pace);
    const { time } = this.fight;
    if (this.config.mode === 'versus' && this.status === 'running') {
      if (time >= this.nextPresenceAt) {
        this.outbox.push({ type: 'presence', idleFor: time - this.lastActivityAt, pace: this.fight.me.pace });
        this.nextPresenceAt += PRESENCE_EVERY;
      }
      if (this.bothIdle()) this.endInPeace(true);
    }
    if (!this.nudged && time - this.lastActivityAt >= NUDGE_AFTER) {
      this.nudged = true;
      this.pending.push({ type: 'idleNudge' });
    }
    return this.flush();
  }

  /** How the Match went so far. */
  stats(): MatchStats {
    const { time, me } = this.fight;
    const { correctWords, correctLetters, wrong, destroyed, arrived, fired, hit, defended } = me.stats;
    return {
      elapsed: time,
      correctWords,
      correctLetters,
      wrongSubmits: wrong,
      bulletsDestroyed: destroyed,
      bulletsArrived: arrived,
      shotsFired: fired,
      shotsHit: hit,
      shotsDefended: defended,
    };
  }

  /** For the metrics: Lives left, peak Pace, the words that got through, my Shots and my power-ups. */
  details(): MatchDetails {
    const { me } = this.fight;
    return {
      lives: me.lives,
      peakPace: this.peakPace,
      missed: [...this.missed],
      attacks: this.attacks.map((a) => ({ ...a })),
      powerUps: { won: me.stats.won, used: [...this.usedPowerUps] },
    };
  }

  state(): GameViewState {
    const { me, foe } = this.fight;
    return {
      lives: me.lives,
      typedWord: me.typed,
      attackWord: me.attackWord,
      wordBullets: me.bullets.map((b) => ({ id: b.id, word: b.word, flight: b.flight })),
      shots: foe.bullets.map((b) => ({ id: b.id, word: b.word, flight: b.flight })),
      enemyDamage: Math.min(1, (STARTING_LIVES - foe.lives) * DAMAGE_PER_LIFE),
      pace: { player: me.pace, enemy: foe.pace },
      idle: this.idleState(),
    };
  }

  // ---- internals ----

  /** Take in what just happened in the arena: the view's events, the numbers, and the end of the Match. */
  private settle() {
    const events = this.fight.drainEvents();
    for (const e of events) {
      this.pending.push(...this.viewEvents(e));
      this.count(e);
      if (e.type !== 'over') continue;
      this.status = e.winner === this.fight.me ? 'won' : 'lost';
      // Bullets landing in the same moment can take the Life that was "the last" too: that is the end, no alarm.
      if (this.status === 'lost') this.pending = this.pending.filter((p) => p.type !== 'lastLife');
    }
    if (this.arena && this.arenaEvents.length < MAX_ARENA_EVENTS) this.arenaEvents.push(...events);
  }

  private viewEvents(e: ArenaEvent): ViewEvent[] {
    const mine = 'side' in e && e.side === this.fight.me;
    switch (e.type) {
      case 'fired':
        return mine ? [{ type: 'attackFired', id: e.bullet.id, word: e.bullet.word }] : [{ type: 'enemyFired', id: e.bullet.id }];
      case 'destroyed':
        return [{ type: mine ? 'wordBulletDestroyed' : 'shotDefended', id: e.bullet.id }];
      case 'arrived':
        return [{ type: mine ? 'wordBulletArrived' : 'shotHit', id: e.bullet.id }];
      case 'closeWarning':
        return [{ type: 'closeWarning', id: e.bullet.id }];
      case 'lifeLost':
      case 'lastLife':
      case 'wrongSubmit':
        return mine ? [{ type: e.type }] : [];
      default:
        return []; // the power-ups' own moments: `takeArenaEvents`
    }
  }

  private count(e: ArenaEvent) {
    const { me, foe } = this.fight;
    if (e.type === 'used' && e.side === me && this.usedPowerUps.length < MAX_USED) this.usedPowerUps.push(e.id);
    if (e.type === 'arrived' && e.side === me && this.missed.length < MAX_MISSED) this.missed.push(e.bullet.word);
    if (e.type !== 'arrived' && (e.type !== 'destroyed' || e.by !== 'typed')) return;
    const i = e.side === foe ? shotOf(e.bullet.id) : null;
    const attack = this.attacks.find((a) => a.i === i);
    if (i === null || !attack) return;
    const left = (this.untyped.get(i) ?? 1) - 1;
    if (e.type === 'arrived') attack.o = 'hit';
    else {
      this.untyped.set(i, left);
      if (left === 0 && attack.o === 'flying') attack.o = 'defended';
    }
  }

  /** Who is Idle right now, for the view. Practice has no Attack word to nudge, and nothing is Idle once the Match ends. */
  private idleState(): IdleViewState {
    if (this.config.mode !== 'versus' || this.status !== 'running') return { nudging: false, opponentIdle: false, peaceIn: null };
    const mine = this.fight.time - this.lastActivityAt;
    const theirs = this.opponentIdle ? this.opponentIdle.idleFor + (this.fight.time - this.opponentIdle.at) : 0;
    const nudging = mine >= NUDGE_AFTER;
    const opponentIdle = this.opponentIdle !== null && theirs >= NUDGE_AFTER;
    // Peace comes when both have been Idle for over PEACE_AFTER: it waits for whoever has been Idle for less time.
    const peaceIn = nudging && opponentIdle ? Math.max(0, PEACE_AFTER - mine, PEACE_AFTER - theirs) : null;
    return { nudging, opponentIdle, peaceIn };
  }

  private bothIdle() {
    if (!this.opponentIdle) return false;
    const mine = this.fight.time - this.lastActivityAt;
    const theirs = this.opponentIdle.idleFor + (this.fight.time - this.opponentIdle.at);
    return mine > PEACE_AFTER && theirs > PEACE_AFTER;
  }

  private endInPeace(tellOpponent: boolean) {
    if (this.status !== 'running') return;
    this.status = 'peace';
    this.pending.push({ type: 'peace' });
    if (tellOpponent) this.outbox.push({ type: 'peace' });
  }

  private flush() {
    const events = this.pending;
    this.pending = [];
    return events;
  }

  private activity() {
    const pause = this.fight.time - this.lastActivityAt;
    this.lastActivityAt = this.fight.time;
    this.nudged = false;
    // The opponent works out my Idle time from my last report plus the time since, which is right while I stay Idle.
    // Once I type it overshoots until my next report: after a long enough pause it could wrongly pass 5 s (nudge,
    // PEACE IN, even Peace), so tell them now that I'm back.
    if (this.config.mode === 'versus' && pause >= ACTIVE_REPORT_AFTER) {
      this.outbox.push({ type: 'presence', idleFor: 0, pace: this.fight.me.pace });
    }
  }

  /** What changing the Typed word from `before` to `word` was, as a key press (null: not one letter added or removed). */
  private keyPress(before: string, word: string): KeyPress | null {
    const was = [...before].length;
    const now = [...word].length;
    if (now === was - 1) return { kind: 'backspace' };
    if (now !== was + 1) return null;
const { me } = this.fight;
    // An Attack word the player can't see must not give its letters away by sound.
    const hidden = this.config.powerUps?.items.some((p) => p.hidesAttackWord?.(me));
    const targets = [...me.bullets.map((x) => x.word), hidden ? '' : me.attackWord].filter(Boolean);
    return targets.some((t) => matchPrefix(word, t) === now) ? { kind: 'match', index: now - 1 } : { kind: 'noMatch' };
  }
}

/** Which of my Shots a word in the opponent's sky is from (`s4`, `s4.1`); null for one a power-up sent. */
function shotOf(id: string): number | null {
  const m = /^s(\d+)/.exec(id);
  return m ? Number(m[1]) : null;
}
