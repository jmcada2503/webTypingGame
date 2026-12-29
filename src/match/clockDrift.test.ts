import { beforeAll, describe, expect, test } from 'vitest';
import { FakeTypingInput } from '../input/FakeTypingInput';
import { PeerLink } from '../net/PeerLink';
import { wireOfChannel } from '../net/rtc';
import { FakeNetwork, FakeTimers } from '../net/testing';
import { loadWordList, type WordList } from '../words/wordLists';
import { createAttackWordSource } from './attackWords';
import { MatchEngine } from './MatchEngine';
import { MatchSession } from './MatchSession';
import { ShotVerifier } from './ShotVerifier';
import type { MatchTransport } from './types';

const SEEDS = [111_111, 222_222];
const STEP = 0.1;

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('es');
});

/** One browser: its Match only exists and moves while its tab draws frames (a hidden tab draws none). */
class Player {
  readonly input = new FakeTypingInput();
  session: MatchSession | null = null;
  frozen = false;
  /** Indices of the opponent's Shots that became Word bullets here. */
  readonly accepted: number[] = [];

  constructor(
    private readonly transport: MatchTransport,
    private readonly mySeed: number,
    private readonly theirSeed: number,
  ) {}

  begin() {
    const verifier = new ShotVerifier({ seed: this.theirSeed, list });
    const engine = new MatchEngine({
      mode: 'versus',
      attackWords: createAttackWordSource(this.mySeed, list),
      bulletFlightSeconds: 1000, // nobody loses a Life: these tests are about which Shots get through
      shotFlightSeconds: 1000,
      verifyShot: (shot, at) => {
        const { ok } = verifier.verify(shot, at);
        if (ok) this.accepted.push(shot.i);
        return ok;
      },
    });
    this.session = new MatchSession(engine, this.transport);
    this.session.attachInput(this.input);
    this.session.start();
  }

  frame() {
    if (!this.frozen) this.session?.update(STEP);
  }

  fire() {
    this.input.type(this.session!.state().attackWord);
    this.input.enter();
  }
}

/** Two players on a real `PeerLink` each, over a fake channel. */
function twoPlayers() {
  const timers = new FakeTimers();
  const [chA, chB] = new FakeNetwork(timers).channelPair();
  const a = new Player(new PeerLink(wireOfChannel(chA), timers).toMatchTransport(), SEEDS[0], SEEDS[1]);
  const b = new Player(new PeerLink(wireOfChannel(chB), timers).toMatchTransport(), SEEDS[1], SEEDS[0]);
  const wait = (seconds: number) => {
    for (let n = Math.round(seconds / STEP); n > 0; n--) {
      a.frame();
      b.frame();
      timers.advance(STEP * 1000);
    }
  };
  return { a, b, wait };
}

describe('players whose Match clocks are apart', () => {
  test('one whose tab was hidden during the Countdown starts late: every Shot still gets through, both ways', () => {
    const { a, b, wait } = twoPlayers();
    a.begin();
    wait(2);
    a.fire();
    wait(2);
    a.fire();
    wait(1);
    b.begin(); // 5 s late, with two Shots already sent
    for (let n = 0; n < 3; n++) {
      wait(2);
      a.fire();
      b.fire();
    }
    wait(1);
    expect(b.accepted).toEqual([0, 1, 2, 3, 4]);
    expect(a.accepted).toEqual([0, 1, 2]);
  });

  test('one whose tab is hidden for a while mid-Match: every Shot still gets through, both ways', () => {
    const { a, b, wait } = twoPlayers();
    a.begin();
    b.begin();
    wait(2);
    a.fire();
    b.fire();
    wait(1);
    b.frozen = true;
    wait(4);
    a.fire();
    b.frozen = false;
    for (let n = 0; n < 3; n++) {
      wait(2);
      a.fire();
      b.fire();
    }
    wait(1);
    expect(b.accepted).toEqual([0, 1, 2, 3, 4]);
    expect(a.accepted).toEqual([0, 1, 2, 3]);
  });
});
