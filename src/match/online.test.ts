import { beforeAll, describe, expect, test } from 'vitest';
import { FakeTypingInput } from '../input/FakeTypingInput';
import { PeerLink } from '../net/PeerLink';
import { wireOfChannel } from '../net/rtc';
import { FakeNetwork, FakeTimers } from '../net/testing';
import type { Arena, Side } from '../powerups/Arena';
import { POWER_UPS } from '../powerups/registry';
import { POWER_UP_IDS, type ArenaEvent, type PowerUpId } from '../powerups/types';
import { loadWordList, type WordList } from '../words/wordLists';
import { createAttackWordSource, REMATCH_INDEX_STRIDE } from './attackWords';
import { MATCH_FLIGHT, MatchEngine } from './MatchEngine';
import { MatchSession } from './MatchSession';
import { ShotVerifier } from './ShotVerifier';
import type { MatchTransport, NetEvent } from './types';

const FRAME = 1 / 60;

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const seeded = (seed: number) => {
  let s = (seed * 7919 + 13) % 2147483647;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
};

/** One browser: a real session, input and shot check. It only moves while its tab draws frames. */
class Player {
  readonly input = new FakeTypingInput();
  session!: MatchSession;
  frozen = false;
  rejected = 0;
  readonly events: ArenaEvent[] = [];
  readonly sent: NetEvent[] = [];
  private matches = 0;

  constructor(
    private readonly transport: MatchTransport,
    private readonly seeds: { mine: number; theirs: number },
    private readonly random: () => number,
  ) {}

  begin() {
    this.session?.dispose();
    const startIndex = this.matches++ * REMATCH_INDEX_STRIDE;
    const verifier = new ShotVerifier({ seed: this.seeds.theirs, list, startIndex });
    const engine = new MatchEngine({
      mode: 'versus',
      attackWords: createAttackWordSource(this.seeds.mine, list),
      startIndex,
      bulletFlightSeconds: 8,
      shotFlightSeconds: 8,
      flightRamp: MATCH_FLIGHT,
      powerUps: { items: POWER_UPS, list, random: this.random },
      verifyShot: (shot, at) => {
        const { ok } = verifier.verify(shot, at);
        if (!ok) this.rejected++;
        return ok;
      },
    });
    const { transport, sent } = this;
    this.session = new MatchSession(engine, { onEvent: (cb) => transport.onEvent(cb), send: (e) => (sent.push(e), transport.send(e)) });
    this.input.setEnabled(true);
    this.session.attachInput(this.input);
    this.session.start();
  }

  get arena(): Arena {
    return this.session.arena!;
  }

  frame(dt = FRAME) {
    if (this.frozen || !this.session) return;
    this.session.update(dt);
    this.events.push(...this.session.takeArenaEvents());
    this.session.takeSounds();
  }

  say(word: string) {
    if (this.session.status !== 'running') return;
    this.input.type(word);
    this.input.enter();
  }

  fire() {
    this.say(this.session.state().attackWord);
  }

  /** Win it and press Tab. */
  use(id: PowerUpId) {
    const { me } = this.arena;
    me.slots = [];
    this.arena.win(me, id);
    this.session.usePowerUp();
  }
}

/** `idle`: nobody touches the keyboard while time passes (else both keep pressing keys, so there is no Peace). */
function twoPlayers({ seed = 1, latencyMs = 40, begin = true, idle = false } = {}) {
  const timers = new FakeTimers();
  const net = new FakeNetwork(timers);
  net.latencyMs = latencyMs;
  const [chA, chB] = net.channelPair();
  const seeds = [111_111 + seed, 222_222 + seed];
  const a = new Player(new PeerLink(wireOfChannel(chA), timers).toMatchTransport(), { mine: seeds[0], theirs: seeds[1] }, seeded(seed));
  const b = new Player(new PeerLink(wireOfChannel(chB), timers).toMatchTransport(), { mine: seeds[1], theirs: seeds[0] }, seeded(seed + 5000));
  if (begin) [a, b].forEach((p) => p.begin());
  const wait = (seconds: number) => {
    for (let n = Math.round(seconds / FRAME); n > 0; n--) {
      if (!idle && n % 60 === 0) [a, b].forEach((p) => p.input.type(p.input.typedWord));
      a.frame();
      b.frame();
      timers.advance(FRAME * 1000);
    }
  };
  /** Everything sent has arrived, and no time passed in the Match. */
  const settle = () => {
    for (let n = 0; n < 3; n++) {
      a.frame(0);
      b.frame(0);
      timers.advance(latencyMs * 2 + 1);
    }
  };
  return { a, b, net, wait, settle };
}

/** What a browser knows about one side, in terms both browsers share. */
const picture = (side: Side) => ({
  lives: side.lives,
  words: side.bullets.map((b) => `${b.id.slice(1)}:${b.word}:${b.lives}:${b.data.shell ?? ''}`).sort(),
  loaded: [side.loaded, ...side.waiting],
  shield: side.effects.has('shield'),
  used: Object.fromEntries([...side.used].sort()),
});

function expectAgreement(a: Player, b: Player, note = '') {
  expect(picture(b.arena.foe), `${note}: B's copy of A`).toEqual(picture(a.arena.me));
  expect(picture(a.arena.foe), `${note}: A's copy of B`).toEqual(picture(b.arena.me));
  expect([a.rejected, b.rejected], `${note}: rejected Shots`).toEqual([0, 0]);
}
const wordsAt = (p: Player) => p.arena.me.bullets.map((b) => b.word);

describe.each(POWER_UP_IDS)('%s', (id) => {
  test.each(['a', 'b'] as const)('used by %s with words flying both ways: both browsers agree, then and until it is over', (who) => {
    const { a, b, wait, settle } = twoPlayers();
    const [user, other] = who === 'a' ? [a, b] : [b, a];
    if (id === 'extralife') {
      other.fire();
      other.fire();
      wait(10.2);
      expect(user.arena.me.lives).toBe(1);
    }
    for (let i = 0; i < 4; i++) {
      a.fire();
      wait(0.15);
      b.fire();
      wait(0.25);
    }
    user.use(id);
    settle();
    expectAgreement(a, b, 'just used');
    user.fire(); // a loaded one leaves with this Shot
    for (let i = 0; i < 12; i++) {
      wait(0.5);
      settle();
      if (a.session.status === 'running' && b.session.status === 'running') expectAgreement(a, b, `after ${(i + 1) / 2} s`);
    }
    expect(other.events.filter((e) => e.type === 'used' && e.side === other.arena.foe)).toEqual([expect.objectContaining({ id })]);
    wait(20);
    settle();
    if (a.session.status === 'running') expectAgreement(a, b, 'at the end');
    else expect([a.session.status, b.session.status].sort()).toEqual(['lost', 'won']);
  });
});

describe('what each one does to the other browser', () => {
  test('Return: my nearest word flies at them, with its text and Lives', () => {
    const { a, b, wait, settle } = twoPlayers();
    b.fire();
    wait(1);
    const [word] = wordsAt(a);
    a.use('return');
    settle();
    expect(wordsAt(a)).toEqual([]);
    expect(wordsAt(b)).toEqual([word]);
  });

  test('Return with no word flying stays in its slot and the opponent never hears of it', () => {
    const { a, b, settle } = twoPlayers();
    a.use('return');
    settle();
    expect(a.arena.me.slots).toEqual(['return']);
    expect(a.session.details().powerUps.used).toEqual([]);
    expect(a.events.map((e) => e.type)).toContain('notYet');
    expect(b.events.map((e) => e.type)).not.toContain('used');
  });

  test('Scramble: they get other letters, I see the same ones, and what they typed is gone from the real input', () => {
    const { a, b, wait, settle } = twoPlayers();
    a.fire();
    wait(1);
    const [before] = wordsAt(b);
    b.input.type(before.slice(0, 1));
    a.use('scramble');
    wait(1);
    settle();
    expect(wordsAt(b)[0]).not.toBe(before);
    expect(a.arena.foe.bullets.map((x) => x.word)).toEqual(wordsAt(b));
    expect(b.input.typedWord).toBe('');
    b.say(wordsAt(b)[0]);
    settle();
    expect(a.session.stats().shotsDefended).toBe(1);
  });

  test('Giant word: 2 Lives', () => {
    const { a, b, wait, settle } = twoPlayers();
    a.use('giant');
    wait(17.5);
    settle();
    expect([b.arena.me.lives, a.arena.foe.lives]).toEqual([1, 1]);
    expect(a.session.stats()).toMatchObject({ shotsFired: 1, shotsHit: 1 });
    expect(b.session.stats().bulletsArrived).toBe(1);
  });

  test('Triple shot: three words, 3 Lives, one Match lost and won', () => {
    const { a, b, wait, settle } = twoPlayers();
    a.use('triple');
    a.fire();
    settle();
    expect(new Set(wordsAt(b)).size).toBe(1);
    expect(wordsAt(b)).toHaveLength(3);
    wait(10.5);
    settle();
    expect([a.session.status, b.session.status]).toEqual(['won', 'lost']);
    expect(a.session.stats()).toMatchObject({ shotsFired: 3, shotsHit: 3 });
    expect(a.session.details().attacks).toEqual([expect.objectContaining({ i: 0, o: 'hit' })]);
  });
});

describe('messages that cross on the way', () => {
  test('both use Big Bang at the same moment', () => {
    const { a, b, wait, settle } = twoPlayers({ latencyMs: 150 });
    for (let i = 0; i < 5; i++) {
      a.fire();
      b.fire();
      wait(0.3);
    }
    a.use('bigbang');
    b.use('bigbang');
    wait(1.5);
    settle();
    expectAgreement(a, b);
    // Three of each one's five came back to its sender, two were destroyed.
    expect([wordsAt(a).length, wordsAt(b).length]).toEqual([3, 3]);
  });

  test.each(['freeze', 'return', 'scramble'] as const)('I destroy a word while their %s is on its way', (id) => {
    const { a, b, wait, settle } = twoPlayers({ latencyMs: 200 });
    a.fire();
    b.fire();
    wait(1);
    a.fire();
    b.fire();
    wait(0.6);
    b.use(id);
    a.say(wordsAt(a)[0]);
    wait(id === 'scramble' ? 0.75 : 0.1);
    if (wordsAt(a)[0]) a.say(wordsAt(a)[0]);
    settle();
    expectAgreement(a, b);
    wait(3);
    settle();
    expectAgreement(a, b);
  });

  test('a Triple shot half destroyed when what is left is returned', () => {
    const { a, b, wait, settle } = twoPlayers({ latencyMs: 150 });
    a.use('triple');
    a.fire();
    wait(1);
    b.say(wordsAt(b)[0]);
    b.use('return');
    a.fire();
    settle();
    expectAgreement(a, b);
    expect(b.arena.me.bullets.filter((x) => x.power === 'triple')).toHaveLength(1);
    a.say(wordsAt(a)[0]);
    settle();
    expectAgreement(a, b);
    expect(b.session.stats()).toMatchObject({ shotsFired: 1, shotsDefended: 1 });
  });

  test('a word returned, and returned again', () => {
    const { a, b, wait, settle } = twoPlayers();
    a.use('shell');
    a.fire();
    wait(1);
    const [word] = wordsAt(b);
    b.use('return');
    wait(0.5);
    a.use('return');
    settle();
    expect(wordsAt(b)).toEqual([word]);
    expectAgreement(a, b);
    b.say(word); // its shell is still on
    settle();
    expectAgreement(a, b);
    expect(wordsAt(b)).toEqual([word]);
    b.say(word);
    settle();
    expect(wordsAt(b)).toEqual([]);
    expectAgreement(a, b);
  });
});

describe('a Match that is not in step', () => {
  const useAll = (a: Player, b: Player, wait: (s: number) => void) => {
    for (const id of ['shield', 'ink', 'hack', 'scramble', 'rocket', 'freeze', 'shell', 'giant'] as const) {
      a.use(id);
      a.fire();
      b.say(wordsAt(b)[0] ?? '');
      wait(0.7);
    }
  };

  test('B starts 5 s late, its tab hidden during the Countdown', () => {
    const { a, b, wait, settle } = twoPlayers({ begin: false });
    a.begin();
    a.fire();
    a.use('triple');
    a.fire();
    a.use('ink');
    for (let i = 0; i < 300; i++) a.frame();
    wait(0);
    settle();
    b.begin();
    settle();
    expect(wordsAt(b)).toHaveLength(4);
    expectAgreement(a, b);
    useAll(b, a, wait);
    settle();
    expectAgreement(a, b);
  });

  test("B's tab is hidden for a while in the middle", () => {
    const { a, b, wait, settle } = twoPlayers();
    b.fire();
    wait(1);
    b.frozen = true;
    a.use('freeze');
    a.use('scramble');
    a.fire();
    wait(4);
    b.frozen = false;
    useAll(a, b, wait);
    settle();
    expectAgreement(a, b);
  });

  test('held in the middle of an effect: its time stops, Tab does nothing, and it goes on after', () => {
    const { a, b, wait, settle } = twoPlayers();
    b.fire();
    wait(2);
    a.use('freeze');
    wait(1);
    settle();
    const left = a.arena.me.effects.get('freeze')!.left;
    a.arena.win(a.arena.me, 'ink');
    [a, b].forEach((p) => p.session.hold(true));
    a.session.usePowerUp();
    wait(20);
    expect(a.arena.me.effects.get('freeze')!.left).toBe(left);
    expect(a.arena.me.slots).toEqual(['ink']);
    [a, b].forEach((p) => p.session.hold(false));
    wait(left + 0.1);
    settle();
    expect([a.arena.me.effects.has('freeze'), b.arena.foe.effects.has('freeze')]).toEqual([false, false]);
    expectAgreement(a, b);
  });

  test('a Rematch starts with nothing left over', () => {
    const { a, b, wait, settle } = twoPlayers();
    useAll(a, b, wait);
    b.use('ink');
    a.begin();
    b.begin();
    settle();
    for (const p of [a, b])
      for (const side of [p.arena.me, p.arena.foe]) {
        expect(side).toMatchObject({ lives: 3, bullets: [], slots: [], loaded: null, waiting: [], timesUsed: 0 });
        expect(side.effects.size).toBe(0);
      }
    a.fire();
    b.fire();
    wait(1);
    settle();
    expectAgreement(a, b);
    expect(wordsAt(b)).toHaveLength(1);
  });
});

describe('Tab', () => {
  test('does nothing before the start or after the end', () => {
    const { a } = twoPlayers({ begin: false });
    a.begin();
    const idle = new MatchSession(new MatchEngine({ mode: 'versus', attackWords: createAttackWordSource(1, list), bulletFlightSeconds: 8, shotFlightSeconds: 8, powerUps: { items: POWER_UPS, list } }));
    idle.arena!.win(idle.arena!.me, 'ink');
    idle.usePowerUp();
    expect(idle.arena!.me.slots).toEqual(['ink']);
    a.arena.win(a.arena.me, 'ink');
    for (let i = 0; i < 3; i++) a.arena.sendBullet(a.arena.me, { word: `w${i}`, flight: 0.999 });
    a.frame(0.1);
    expect(a.session.status).toBe('lost');
    a.session.usePowerUp();
    expect(a.arena.me.slots).toEqual(['ink']);
  });

  test('with nothing held it is not activity: a player who only presses Tab still gets the nudge', () => {
    const { a, wait } = twoPlayers({ idle: true });
    wait(4.5);
    a.session.usePowerUp();
    wait(3);
    expect(a.session.state().idle.nudging).toBe(true);
  });

  test('counts as activity: the player is not Idle', () => {
    const { a, wait } = twoPlayers({ idle: true });
    wait(4.5);
    a.use('ink');
    wait(3);
    expect(a.session.state().idle.nudging).toBe(false);
  });
});

test('a power-up clearing what I typed is not me being active', () => {
  const { a, b, wait } = twoPlayers({ idle: true });
  a.fire();
  wait(1);
  b.input.type(wordsAt(b)[0].slice(0, 1));
  wait(4.6);
  a.use('scramble');
  wait(1.5);
  expect(b.input.typedWord).toBe('');
  expect(b.session.state().idle.nudging).toBe(true);
});

describe('played at random', () => {
  /** Plays like a person would, badly: types a word, fires, wins and uses things, in random order. */
  function play(seed: number) {
    const random = seeded(seed * 31 + 7);
    const game = twoPlayers({ seed, latencyMs: Math.floor(random() * 250) });
    const { a, b, wait, settle } = game;
    const act = (p: Player) => {
      if (p.session.status !== 'running') return;
      const r = random();
      const { me } = p.arena;
      if (r < 0.3 && me.bullets.length > 0) p.say(me.bullets[Math.floor(random() * me.bullets.length)].word);
      else if (r < 0.7) p.fire();
      else if (r < 0.8) p.input.type((me.bullets[0]?.word ?? me.attackWord).slice(0, 2));
      else if (r < 0.95) {
        p.arena.win(me, random() < 0.5 ? undefined : POWER_UP_IDS[Math.floor(random() * POWER_UP_IDS.length)]);
        p.session.usePowerUp();
      } else p.session.usePowerUp();
    };
    for (let step = 0; step < 600 && a.session.status === 'running' && b.session.status === 'running'; step++) {
      if (random() < 0.35) act(a);
      if (random() < 0.35) act(b);
      if (random() < 0.01) a.frozen = !a.frozen;
      wait(0.1 + random() * 0.5);
      if (step % 25 === 24) {
        a.frozen = false;
        settle();
        if (a.session.status === 'running' && b.session.status === 'running') expectAgreement(a, b, `seed ${seed}, step ${step}`);
      }
    }
    a.frozen = false;
    settle();
    return game;
  }

  test('150 Matches: the pictures agree all along, and both browsers agree on who won', () => {
    let ties = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const { a, b } = play(seed);
      const end = [a.session.status, b.session.status].sort().join();
      // Both lost their last Life while the news was on its way: each saw itself lose first (the same without power-ups).
      if (end === 'lost,lost') {
        expect([a.arena.me.lives, b.arena.me.lives], `seed ${seed}`).toEqual([0, 0]);
        ties++;
        continue;
      }
      expect(end, `seed ${seed}`).toBe('lost,won');
      expect([a.rejected, b.rejected], `seed ${seed}`).toEqual([0, 0]);
    }
    expect(ties).toBeLessThan(8);
  }, 60_000);
});
