// The rules of a Match with power-ups: two sides, the words flying at each, what they hold and what is done to them.
import { createAttackWordSource } from '../match/attackWords';
import { flightAt, MATCH_FLIGHT } from '../match/flight';
import type { AttackWordSource, NetEvent, WordKey } from '../match/types';
import { matchPrefix } from '../utils/matchPrefix';
import { TIERS, type WordList } from '../words/wordLists';
import type { ArenaEvent, Bullet, BulletSpec, Effect, PowerUp, PowerUpId, Strength } from './types';

export const LIVES = 3;
export const SLOTS = 2;
/** The most words one Shot may turn into. */
export const MAX_SHOTS = 3;
const CLOSE_WARNING = 0.8;
const PACE_WINDOW = 10;

/** Chances by how the Match is going. Tuned by playing; change them here only. */
export const RULES = {
  odds: {
    ahead: { light: 57, medium: 35, strong: 8 },
    even: { light: 40, medium: 45, strong: 15 },
    behind: { light: 10, medium: 40, strong: 50 },
  } as Record<Standing, Record<Strength, number>>,
  /** Share of the words flying at me that glow. */
  glow: { ahead: 1 / 5, even: 1 / 4, behind: 1 / 3 } as Record<Standing, number>,
  /** One of the first this many always glows. */
  glowWithin: 3,
  /** Same Lives: this many more words to defend against counts as behind. */
  wordGap: 1,
  /** Same Lives and as many words flying: this much lower Pace (letters / s) counts as behind. */
  paceGap: 0.7,
  /**
   * A rescue: losing, with at least `words` still flying at me besides the glowing one just typed. Then what I win is
   * mostly Big Bang, or Freeze; the rest of the time (1 - both) it is rolled as usual, so it isn't a sure thing.
   */
  rescue: { on: true, words: 2, bigbang: 0.6, freeze: 0.25 },
  /** Each time a player uses a strong power-up, that player's chance of the same one again is multiplied by this. */
  fade: 0.5,
  /** A glowing word a power-up sent (Triple shot) gives the one it favors this often; the rest of the time any, as usual. */
  favored: 0.5,
  /** On the last Life: the chance of an Extra Life (once per match). Big, but never a sure thing. */
  lastLife: 0.4,
  /** Behind: words up to this long are the ones that tend to glow. */
  shortWord: 6,
};
export type Standing = 'ahead' | 'even' | 'behind';

const isWord = (typed: string, word: string) => matchPrefix(typed, word) === [...word].length && [...typed].length === [...word].length;

const NO_WORDS: WordList = { short: [], medium: [], long: [] };

export class Side {
  lives = LIVES;
  typed = '';
  /** '' when it has none (Practice), or on the copy of the opponent. */
  attackWord = '';
  attackIndex = 0;
  /** Arena time the Attack word was picked. */
  attackPickedAt = 0;
  /** Words flying at this side. */
  bullets: Bullet[] = [];
  slots: PowerUpId[] = [];
  /** The 'load' power-up waiting on this side's Attack word, and the ones waiting for later Attack words. */
  loaded: PowerUpId | null = null;
  waiting: PowerUpId[] = [];
  readonly effects = new Map<PowerUpId, Effect>();
  /** Letters of right words per second, over the last 10 s. */
  pace = 0;
  /** How many normal words flew at it, and whether one glowed. */
  arrivals = 0;
  glowed = false;
  timesUsed = 0;
  /** Times each power-up was used by this side. */
  readonly used = new Map<PowerUpId, number>();
  words: { t: number; chars: number }[] = [];
  stats = {
    /** Right submits, and their letters. A word typed twice because of its shell counts twice. */
    correctWords: 0,
    correctLetters: 0,
    wrong: 0,
    /** Words flying at it that it destroyed by typing them. */
    destroyed: 0,
    /** Words that landed on it. */
    arrived: 0,
    /** Words it sent at the opponent: each one of a Triple shot, and the ones a power-up sends or turns back. */
    fired: 0,
    /** Of those, how many landed, and how many the opponent typed. */
    hit: 0,
    defended: 0,
    /** Power-ups won, the ones dropped because both slots were full included. */
    won: 0,
  };

  constructor(readonly name: 'me' | 'foe') {}
}

/** A Match against another browser: `me` is played here, `foe` is a copy of the opponent kept by messages. */
export interface OnlineOptions {
  /** My Attack words; null = none (Practice). */
  attackWords: AttackWordSource | null;
  /** Index of my first Attack word. */
  startIndex?: number;
  /** Tell the opponent. */
  send: (event: NetEvent) => void;
}

export interface ArenaOptions {
  list?: WordList;
  powerUps: readonly PowerUp[];
  random?: () => number;
  /** Seconds a normal word sent at `to` right now flies. Default: the online Match's ramp. */
  flightSeconds?: (time: number, to: 'me' | 'foe') => number;
  /** Omitted: both sides are played here (Practice against the computer, and tests). */
  online?: OnlineOptions;
}

/**
 * Both ships in one place. In local mode this browser decides everything for both sides. Online it only decides what
 * happens to `me` and says so with `NetEvent`s; `foe` is a copy that changes when the opponent's browser tells
 * (`receive`), so its words never land by themselves. Each side's sky is changed only by its owner, plus the words the
 * other one sends, and messages keep their order: that is why both browsers end up with the same picture whatever crosses
 * on the way.
 */
export class Arena {
  readonly me = new Side('me');
  readonly foe = new Side('foe');
  readonly random: () => number;
  readonly list: WordList;
  time = 0;
  winner: Side | null = null;
  /** Dev switch: words still land but take no Lives. */
  immortal = false;
  /** Dev switch: multiplies how often words glow. */
  glowBoost = 1;
  /** Names of sounds to play, in order. */
  private soundQueue: string[] = [];
  private queue: ArenaEvent[] = [];
  private nextId = 1;
  private nextThrown = 0;
  /** Words the opponent's power-ups sent me, by power-up. */
  private readonly thrown = new Map<PowerUpId, number>();
  /** My Lives as the opponent knows them. */
  private toldLives = LIVES;
  /** A use of the opponent's is being repeated here on the copy: the words it sends come by message. */
  private copying = false;
  /** How each word was when it was sent, for turning it back. */
  private readonly launched = new WeakMap<Bullet, { power: PowerUpId | null; keys: string[]; slow: number }>();
  private readonly powerUps: readonly PowerUp[];
  private readonly sources: Partial<Record<'me' | 'foe', AttackWordSource>>;
  private readonly online: OnlineOptions | null;
  private readonly normalFlight: (time: number, to: 'me' | 'foe') => number;
  private listed: Set<string> | null = null;

  constructor(options: ArenaOptions) {
    this.random = options.random ?? Math.random;
    this.list = options.list ?? NO_WORDS;
    this.powerUps = options.powerUps;
    this.online = options.online ?? null;
    this.normalFlight = options.flightSeconds ?? ((time) => flightAt(MATCH_FLIGHT, time));
    if (this.online) {
      this.sources = { me: this.online.attackWords ?? undefined };
      this.me.attackIndex = this.online.startIndex ?? 0;
    } else {
      const seed = () => Math.floor(this.random() * 2 ** 32);
      this.sources = { me: createAttackWordSource(seed(), this.list), foe: createAttackWordSource(seed(), this.list) };
    }
    for (const s of [this.me, this.foe]) s.attackWord = this.sources[s.name]?.wordAt(s.attackIndex, 0) ?? '';
  }

  /** Does this browser decide what happens to `side`? Both sides in local mode, only `me` online. */
  owns(side: Side) {
    return side === this.me || !this.online;
  }

  other(side: Side) {
    return side === this.me ? this.foe : this.me;
  }

  powerUp(id: PowerUpId): PowerUp {
    const p = this.powerUps.find((x) => x.id === id);
    if (!p) throw new Error(`No power-up ${id}`);
    return p;
  }

  /** The word with this id flying at `side`, also when the id comes from the other browser. */
  word(side: Side, id: string): Bullet | undefined {
    // Online the two browsers' ids of a word only differ in the first letter (whose sky it is in).
    return side.bullets.find((b) => b.id === id) ?? (this.online ? side.bullets.find((b) => b.id.slice(1) === id.slice(1)) : undefined);
  }

  // ---- what the players do ----

  type(side: Side, word: string) {
    if (!this.winner) side.typed = word;
  }

  submit(side: Side, word: string) {
    if (this.winner) return;
    side.typed = '';
    const target = side.bullets.filter((b) => isWord(word, b.word)).sort((a, b) => b.flight - a.flight)[0];
    if (target) {
      this.countWord(side, target.word);
      const keeper = this.powerUps.find((p) => p.absorb?.(target, side, this));
      if (keeper) {
        this.tellWord(target, 'cracked', keeper.id);
        return this.emit({ type: 'absorbed', side, bullet: target, by: keeper.id });
      }
      side.stats.destroyed++;
      // How the player is doing is judged with the word they just typed still there.
      const prize = target.glow ? (this.favored(side, target) ?? this.roll(side, target)) : null;
      this.destroy(side, target, 'typed');
      if (prize) this.win(side, prize);
    } else if (side.attackWord && isWord(word, side.attackWord)) this.fire(side);
    else {
      side.stats.wrong++;
      this.emit({ type: 'wrongSubmit', side });
    }
  }

  /** Tab: use the next held power-up. One that can't do anything yet stays where it is. */
  useNext(side: Side) {
    const id = side.slots[0];
    if (!id || this.winner) return null;
    if (this.powerUp(id).canUse?.(side, this.other(side), this) === false) {
      this.emit({ type: 'notYet', side, id });
      return null;
    }
    side.slots.shift();
    this.use(side, id);
    return id;
  }

  /** Use one directly (Tab, the dev panel's buttons, tests). */
  use(side: Side, id: PowerUpId) {
    const p = this.powerUp(id);
    if (side === this.me) this.tell({ type: 'power', id });
    side.timesUsed++;
    side.used.set(id, (side.used.get(id) ?? 0) + 1);
    this.emit({ type: 'used', side, id });
    this.sound(`${id}.use`);
    if (p.kind === 'load') {
      if (side.loaded) side.waiting.push(id);
      else side.loaded = id;
    } else p.use?.(side, this.other(side), this);
    this.tellLives();
  }

  // ---- what power-ups use ----

  /**
   * Send a word at `to`. The defaults are a normal word at the Match's current speed. Online the opponent only gets the
   * word, its Lives, its power-up and how much slower than normal it flies: `data` and `glow` stay here.
   */
  sendBullet(to: Side, spec: BulletSpec): Bullet {
    if (this.copying) return this.make('copy', to, spec); // the browser of the player who used it sends the real one
    if (!this.online) return this.add(to, `b${this.nextId++}`, spec);
    if (to === this.me) return this.add(to, `p${this.nextId++}`, spec); // a word of the game's own (Practice)
    const key = `t${this.nextThrown++}`;
    const slow = spec.flightSeconds === undefined ? 1 : this.slowness(spec.flightSeconds, to);
    const power = spec.power ?? 'return';
    this.tell({ type: 'throw', i: key, word: spec.word, lives: spec.lives ?? 1, power, slow });
    return this.add(to, `s${key}`, { ...spec, power });
  }

  /**
   * A word flying at `from` turns around and flies at the other side, as it was when it was sent (a shell that is still on
   * stays on). Null, and nothing happens, if it isn't flying there or `from` isn't decided here.
   */
  sendBack(from: Side, bullet: Bullet): Bullet | null {
    if (this.copying || !this.owns(from) || !from.bullets.includes(bullet)) return null;
    from.bullets = from.bullets.filter((b) => b !== bullet);
    const to = this.other(from);
    const spec = this.turnedBack(bullet, to);
    const key = keyOf(bullet);
    if (!this.online || key === null) return this.sendBullet(to, spec);
    const i = `t${this.nextThrown++}`;
    this.tell({ type: 'back', i, from: key });
    return this.add(to, `s${i}`, spec);
  }

  /** Remove a word without a Life lost. */
  destroy(side: Side, bullet: Bullet, by: 'typed' | PowerUpId) {
    if (!this.owns(side) || !side.bullets.includes(bullet)) return;
    side.bullets = side.bullets.filter((b) => b !== bullet);
    if (by === 'typed') {
      this.other(side).stats.defended++;
      const key = keyOf(bullet);
      if (key !== null) this.tell({ type: 'defended', i: key });
    } else this.tellWord(bullet, 'gone', by);
    this.emit({ type: 'destroyed', side, bullet, by });
  }

  startEffect(side: Side, id: PowerUpId, seconds: number, data: Record<string, unknown> = {}) {
    side.effects.set(id, { left: seconds, total: seconds, data });
  }

  endEffect(side: Side, id: PowerUpId) {
    if (side.effects.delete(id)) this.emit({ type: 'effectEnded', side, id });
  }

  /** A moment of a power-up, for its view. The ones in its `tells` also reach the other browser, from the side's owner. */
  fx(id: PowerUpId, name: string, side: Side, data: Record<string, unknown> = {}) {
    if (this.online && this.powerUps.find((p) => p.id === id)?.tells?.includes(name)) {
      if (!this.owns(side)) return;
      this.tell({ type: 'fx', id, name, data });
    }
    this.emit({ type: 'fx', id, name, side, data });
  }

  sound(name: string) {
    this.soundQueue.push(name);
  }

  // ---- winning power-ups ----

  /** Fewer Lives is behind; with the same, more words to defend against; with as many, a clearly lower Pace. */
  standing(side: Side): Standing {
    const o = this.other(side);
    if (side.lives !== o.lives) return side.lives < o.lives ? 'behind' : 'ahead';
    const more = side.bullets.length - o.bullets.length;
    if (Math.abs(more) >= RULES.wordGap) return more > 0 ? 'behind' : 'ahead';
    if (Math.abs(side.pace - o.pace) < RULES.paceGap) return 'even';
    return side.pace < o.pace ? 'behind' : 'ahead';
  }

  /** Losing, with a lot of words on screen, `typed` (the one being typed right now) not counted. */
  needsRescue(side: Side, typed: Bullet | null = null) {
    return RULES.rescue.on && this.standing(side) === 'behind' && side.bullets.filter((b) => b !== typed).length >= RULES.rescue.words;
  }

  /** How likely this one still is for `side`: strong ones get rarer with each use, for that player only. */
  private fading(side: Side, id: PowerUpId) {
    return this.powerUp(id).strength === 'strong' ? RULES.fade ** (side.used.get(id) ?? 0) : 1;
  }

  /** Pick a power-up for `side` by the odds of how it is doing; `typed` is the glowing word that wins it. */
  roll(side: Side, typed: Bullet | null = null): PowerUpId | null {
    const odds = RULES.odds[this.standing(side)];
    let can = this.powerUps.filter((p) => p.canWin?.(side, this.other(side), this) ?? true);
    if (can.length === 0) return null;
    if (side.lives === 1 && can.some((p) => p.id === 'extralife')) {
      if (this.random() < RULES.lastLife) return 'extralife';
      can = can.filter((p) => p.id !== 'extralife'); // that was its chance
      if (can.length === 0) return null;
    }
    if (this.needsRescue(side, typed)) {
      const r = this.random();
      const has = (x: PowerUpId) => can.some((p) => p.id === x);
      const bigbang = has('bigbang') ? RULES.rescue.bigbang * this.fading(side, 'bigbang') : 0;
      const freeze = has('freeze') ? RULES.rescue.freeze * this.fading(side, 'freeze') : 0;
      const id: PowerUpId | null = r < bigbang ? 'bigbang' : r < bigbang + freeze ? 'freeze' : null;
      if (id) return id;
    }
    const size = (s: Strength) => can.filter((p) => p.strength === s).length;
    const weights = can.map((p) => (odds[p.strength] / size(p.strength)) * this.fading(side, p.id));
    let r = this.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < can.length; i++) if ((r -= weights[i]) < 0) return can[i].id;
    return can[can.length - 1].id;
  }

  /** What this glowing word gives before anything is rolled; null most of the time. */
  private favored(side: Side, { power }: Bullet): PowerUpId | null {
    const id = power && this.powerUp(power).glowFavors;
    if (!id || this.random() >= RULES.favored) return null;
    const p = this.powerUps.find((x) => x.id === id);
    return p && (p.canWin?.(side, this.other(side), this) ?? true) ? id : null;
  }

  /** A power-up for `side`: rolled, or the one given. With both slots full it is dropped. */
  win(side: Side, id: PowerUpId | null = this.roll(side)) {
    if (!id) return;
    side.stats.won++;
    if (side.slots.length >= SLOTS) return this.emit({ type: 'dropped', side, id });
    // A rescue goes first in line: one Tab and it is used.
    if (this.needsRescue(side) && (id === 'bigbang' || id === 'freeze')) side.slots.unshift(id);
    else side.slots.push(id);
    this.emit({ type: 'won', side, id });
  }

  // ---- time ----

  /** The speed of a word right now, all power-ups counted. */
  rate(side: Side, b: Bullet) {
    return this.powerUps.reduce((r, p) => r * (p.flightRate?.(b, side, this) ?? 1), 1);
  }

  /** Seconds until a word lands at its current speed. */
  timeLeft(side: Side, b: Bullet) {
    return ((1 - b.flight) * b.flightSeconds) / Math.max(this.rate(side, b), 1e-6);
  }

  update(dt: number) {
    if (this.winner) return;
    this.time += dt;
    for (const p of this.powerUps) p.update?.(dt, this);
    for (const side of [this.me, this.foe]) {
      for (const [id, e] of [...side.effects]) if ((e.left -= dt) <= 0) this.endEffect(side, id);
      const owned = this.owns(side);
      for (const b of [...side.bullets]) {
        b.flight += (dt / b.flightSeconds) * this.rate(side, b);
        // On the copy it waits at the ship until the opponent says what became of it.
        if (!owned) b.flight = Math.min(1, b.flight);
        else if (!b.warned && b.flight >= CLOSE_WARNING && b.flight < 1) {
          b.warned = true;
          this.emit({ type: 'closeWarning', side, bullet: b });
        }
      }
      if (!owned) continue;
      for (const b of side.bullets.filter((x) => x.flight >= 1)) this.land(side, b);
      side.words = side.words.filter((w) => w.t >= this.time - PACE_WINDOW);
      const rate = side.words.reduce((n, w) => n + w.chars, 0) / PACE_WINDOW;
      if (dt > 0) side.pace += (rate - side.pace) * (1 - Math.exp(-dt));
    }
    this.tellLives();
  }

  /** This moment's events and sounds, oldest first; clears both queues. */
  drain(): { events: ArenaEvent[]; sounds: string[] } {
    return { events: this.drainEvents(), sounds: this.drainSounds() };
  }

  drainEvents(): ArenaEvent[] {
    const out = this.queue;
    this.queue = [];
    return out;
  }

  drainSounds(): string[] {
    const out = this.soundQueue;
    this.soundQueue = [];
    return out;
  }

  // ---- online: what the opponent's browser says ----

  /**
   * A message from the opponent, already checked for shape (`readNetEvent`). What makes no sense here (a word that isn't
   * flying) is ignored. `presence` and `peace` are the engine's.
   */
  receive(e: NetEvent) {
    if (this.winner || !this.online) return;
    const { me, foe } = this;
    switch (e.type) {
      case 'shot':
        if (!this.known(`e${e.i}`)) this.launch(foe, e.word, e.i);
        return;
      case 'throw':
        // One per use of the power-up that sends it, and a real word.
        if (this.known(`e${e.i}`) || !this.isListed(e.word) || (this.thrown.get(e.power) ?? 0) >= (foe.used.get(e.power) ?? 0)) return;
        this.thrown.set(e.power, (this.thrown.get(e.power) ?? 0) + 1);
        this.add(me, `e${e.i}`, { word: e.word, lives: e.lives, power: e.power, flightSeconds: this.normalFlight(this.time, 'me') * e.slow });
        return;
      case 'back': {
        // Taken from my own copy, so it can only be a word I really sent, as I sent it.
        const b = this.word(foe, `s${e.from}`);
        if (!b || this.known(`e${e.i}`)) return;
        foe.bullets = foe.bullets.filter((x) => x !== b);
        this.add(me, `e${e.i}`, this.turnedBack(b, me));
        return;
      }
      case 'defended': {
        const b = this.takeFromCopy(e.i);
        if (!b) return;
        me.stats.defended++;
        return this.emit({ type: 'destroyed', side: foe, bullet: b, by: 'typed' });
      }
      case 'hit': {
        const b = this.takeFromCopy(e.i);
        if (b) {
          me.stats.hit++;
          this.emit({ type: 'arrived', side: foe, bullet: b });
        }
        // They are the ones who know, whatever word it was: a lost Match must end on both sides.
        return this.setLives(foe, e.lives);
      }
      case 'word': {
        const b = this.word(foe, `s${e.i}`);
        if (!b) return;
        const p = this.powerUps.find((x) => x.id === e.by);
        if (e.now === 'cracked') {
          p?.absorb?.(b, foe, this);
          return this.emit({ type: 'absorbed', side: foe, bullet: b, by: e.by });
        }
        this.takeFromCopy(e.i);
        if (e.now === 'gone') return this.emit({ type: 'destroyed', side: foe, bullet: b, by: e.by });
        p?.block?.(b, foe, this); // uses up the copy's Shield
        return this.emit({ type: 'blocked', side: foe, bullet: b, by: e.by });
      }
      case 'lives':
        foe.lives = e.lives;
        return;
      case 'power':
        if (!this.powerUps.some((p) => p.id === e.id)) return;
        this.copying = true;
        try {
          this.use(foe, e.id);
        } finally {
          this.copying = false;
        }
        return;
      case 'fx': {
        const p = this.powerUps.find((x) => x.id === e.id);
        if (!p?.tells?.includes(e.name)) return;
        const data = p.heard?.(e.name, e.data, foe, this);
        if (data) this.emit({ type: 'fx', id: e.id, name: e.name, side: foe, data });
      }
    }
  }

  // ---- internals ----

  private emit(e: ArenaEvent) {
    this.queue.push(e);
  }

  private tell(e: NetEvent) {
    this.online?.send(e);
  }

  private tellWord(b: Bullet, now: 'gone' | 'stopped' | 'cracked', by: PowerUpId) {
    const key = keyOf(b);
    if (key !== null) this.tell({ type: 'word', i: key, now, by });
  }

  /** A power-up may change my Lives; landing words tell theirs themselves. */
  private tellLives() {
    if (this.me.lives === this.toldLives) return;
    this.toldLives = this.me.lives;
    this.tell({ type: 'lives', lives: this.me.lives });
  }

  private known(id: string) {
    return this.me.bullets.some((b) => b.id === id);
  }

  private isListed(word: string) {
    this.listed ??= new Set(TIERS.flatMap((t) => this.list[t]));
    return this.listed.has(word);
  }

  private takeFromCopy(key: WordKey) {
    const b = this.word(this.foe, `s${key}`);
    if (b) this.foe.bullets = this.foe.bullets.filter((x) => x !== b);
    return b;
  }

  private countWord(side: Side, word: string) {
    const chars = [...word].length;
    side.stats.correctWords++;
    side.stats.correctLetters += chars;
    side.words.push({ t: this.time, chars });
  }

  private make(id: string, to: Side, spec: BulletSpec): Bullet {
    return { id, flight: 0, flightSeconds: this.normalFlight(this.time, to.name), glow: false, lives: 1, power: null, data: {}, warned: false, ...spec };
  }

  /** Put a word in `to`'s sky. */
  private add(to: Side, id: string, spec: BulletSpec): Bullet {
    const bullet = this.make(id, to, spec);
    this.launched.set(bullet, { power: bullet.power, keys: Object.keys(bullet.data), slow: this.slowness(bullet.flightSeconds, to) });
    to.bullets.push(bullet);
    const from = this.other(to);
    from.stats.fired++;
    this.emit({ type: 'fired', side: from, bullet });
    if (this.owns(to)) for (const p of this.powerUps) p.arrivedInSky?.(bullet, to, this);
    return bullet;
  }

  /** How many times slower than a normal word this Flight is (1 for a normal or a faster one). */
  private slowness(flightSeconds: number, to: Side) {
    return Math.max(1, Math.round((flightSeconds / this.normalFlight(this.time, to.name)) * 100) / 100);
  }

  /**
   * The word as it flies back. Only what it was sent with: both browsers know that much, so both make the same word. A
   * Giant word stays slow, so its long word can be typed; a rocket has burnt out.
   */
  private turnedBack(b: Bullet, to: Side): BulletSpec {
    const sent = this.launched.get(b);
    const data = Object.fromEntries((sent?.keys ?? []).map((k) => [k, b.data[k]]));
    return { word: b.word, lives: b.lives, power: sent?.power ?? 'return', flightSeconds: this.normalFlight(this.time, to.name) * (sent?.slow ?? 1), data: { ...data, returned: true } };
  }

  private fire(side: Side) {
    this.countWord(side, side.attackWord);
    if (side === this.me) this.tell({ type: 'shot', i: side.attackIndex, t: side.attackPickedAt, word: side.attackWord });
    this.launch(side, side.attackWord, side.attackIndex);
    side.attackPickedAt = this.time;
    side.attackWord = this.sources[side.name]?.wordAt(++side.attackIndex, this.time) ?? '';
  }

  /** `from`'s Attack word leaves its ship, changed by the power-up it has loaded (known to both browsers). */
  private launch(from: Side, word: string, index: number) {
    const to = this.other(from);
    const id = from.loaded;
    let shots: BulletSpec[] = [{ word }];
    if (id) shots = (this.powerUp(id).modifyShot?.(shots, from, to, this) ?? shots).slice(0, MAX_SHOTS);
    else if (this.owns(to)) shots[0].glow = this.shouldGlow(to, word);
    const name = this.online ? `${to === this.me ? 'e' : 's'}${index}` : null;
    const bullets = shots.map((s, n) => this.add(to, name === null ? `b${this.nextId++}` : n === 0 ? name : `${name}.${n}`, s));
    if (!id) return;
    from.loaded = from.waiting.shift() ?? null;
    this.emit({ type: 'loadedShotFired', side: from, id, bullets });
  }

  /** Does this normal word glow for the side it flies at? */
  private shouldGlow(to: Side, word: string) {
    to.arrivals++;
    const standing = this.standing(to);
    let chance = RULES.glow[standing] * this.glowBoost;
    // Behind: the same share overall, but mostly on the short words, which they can reach in time.
    if (standing === 'behind') chance *= [...word].length <= RULES.shortWord ? 1.35 : 0.5;
    const glow = this.random() < chance || (!to.glowed && to.arrivals >= RULES.glowWithin);
    to.glowed ||= glow;
    return glow;
  }

  private land(side: Side, b: Bullet) {
    if (this.winner) return;
    const guard = this.powerUps.find((p) => p.block?.(b, side, this));
    side.bullets = side.bullets.filter((x) => x !== b);
    if (guard) {
      this.tellWord(b, 'stopped', guard.id);
      return this.emit({ type: 'blocked', side, bullet: b, by: guard.id });
    }
    side.stats.arrived++;
    this.other(side).stats.hit++;
    this.emit({ type: 'arrived', side, bullet: b });
    if (this.immortal) return;
    const lives = Math.max(0, side.lives - b.lives);
    const key = keyOf(b);
    if (key !== null) this.tell({ type: 'hit', i: key, lives });
    if (side === this.me) this.toldLives = lives;
    this.setLives(side, lives);
  }

  /** Lives lost (never gained): at 0 the Match is over. */
  private setLives(side: Side, lives: number) {
    if (lives >= side.lives) return;
    side.lives = lives;
    this.emit({ type: 'lifeLost', side, lives });
    if (lives === 1) this.emit({ type: 'lastLife', side });
    if (lives > 0) return;
    this.winner = this.other(side);
    this.emit({ type: 'over', winner: this.winner });
  }
}

/** How both browsers call a word online; null for one only this browser knows (local mode, Practice). */
function keyOf(b: Bullet): WordKey | null {
  if (b.id[0] !== 'e') return null;
  const key = b.id.slice(1);
  return /^\d+$/.test(key) ? Number(key) : key;
}
