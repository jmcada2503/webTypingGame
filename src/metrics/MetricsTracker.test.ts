import { describe, expect, it } from 'vitest';
import type { FlowState, OpenWait, PracticeKind, RematchState } from '../flow/types';
import type { MatchDetails, MatchStats } from '../match/MatchEngine';
import type { ConnectionRecord } from '../net/errors';
import type { SoundSettings } from '../audio/soundSettings';
import { POWER_UP_IDS } from '../powerups/types';
import type { PracticeResult } from '../practice/PracticeSession';
import { MetricsTracker } from './MetricsTracker';
import type { MetricRecord } from './records';

const STATS: MatchStats = { elapsed: 60, correctWords: 30, correctLetters: 150, wrongSubmits: 10, bulletsDestroyed: 20, bulletsArrived: 3, shotsFired: 10, shotsHit: 4, shotsDefended: 5 };
const DETAILS: MatchDetails = { lives: 0, peakPace: 4, missed: ['nebula'], attacks: [{ i: 0, w: 'rocket', t: 2, o: 'hit' }], powerUps: { won: 2, used: ['ink', 'rocket'] } };
const PRACTICE: PracticeResult = {
  survivedSeconds: 80, activeSeconds: 70, wordsTyped: 40, lettersTyped: 200, wrongSubmits: 0, accuracy: 1, averagePace: 2.857, peakPace: 4, wpm: 34.28,
  calibrationPace: 3, startLevel: 10, currentLevel: 50,
};

const menu: FlowState = { screen: 'menu', serversResting: false, language: 'en' };
const howto = (secondsLeft: number): FlowState => ({ screen: 'howto', kind: 'public', secondsLeft });
const searching: FlowState = { screen: 'waiting', kind: 'public', phase: 'searching' };
const connecting: FlowState = { screen: 'waiting', kind: 'public', phase: 'connecting' };
const countdown: FlowState = { screen: 'countdown', mode: 'versus', secondsLeft: 5 };
const versus: FlowState = { screen: 'match', mode: 'versus', link: { status: 'ok' } };
const practice: FlowState = { screen: 'match', mode: 'practice', link: { status: 'ok' } };
/** The screens of a Practice run, with what the player waits for meanwhile. */
const run = (kind: PracticeKind, wait: OpenWait | null = null) => ({
  starting: { screen: 'starting', mode: 'practice', run: { kind, wait } } as FlowState,
  playing: { screen: 'match', mode: 'practice', link: { status: 'ok' }, run: { kind, wait } } as FlowState,
  end: (result: 'practiceOver' | 'won' | 'lost'): FlowState => ({ screen: 'end', mode: 'practice', result, run: { kind, wait } }),
});
const PUBLIC: OpenWait = { kind: 'public' };
const end = (result: 'won' | 'lost' | 'peace', rematch: RematchState = { status: 'available', secondsLeft: 10 }): FlowState => ({ screen: 'end', mode: 'versus', result, kind: 'public', rematch });

function setup() {
  let now = 1_790_000_000_000;
  let sound: SoundSettings = { master: 0.8, effects: 1, music: 0.4, keyClicks: true, muted: false };
  let details = DETAILS;
  let practicePowerUps: { won: number; used: string[] } | null | undefined;
  const reports: MetricRecord[] = [];
  const tracker = new MetricsTracker({
    report: (r) => reports.push(r),
    language: () => 'es',
    now: () => now,
    match: () => ({ stats: STATS, details }),
    practice: () => ({ result: PRACTICE, missed: ['casa'], powerUps: practicePowerUps }),
    online: () => ({ matchId: 'abc123', lang: 'es', rttMs: 41.6 }),
    randomId: () => 'run123',
    sound: () => sound,
  });
  const go = (...states: FlowState[]) => states.forEach((s) => tracker.observe(s));
  const wait = (ms: number) => (now += ms);
  const setSound = (s: SoundSettings) => (sound = s);
  const setPowerUps = (powerUps: MatchDetails['powerUps']) => (details = { ...DETAILS, powerUps });
  const setPracticePowerUps = (powerUps: typeof practicePowerUps) => (practicePowerUps = powerUps);
  return { tracker, reports, go, wait, setSound, setPowerUps, setPracticePowerUps };
}

describe('a Match', () => {
  it('reports my side when it ends, with the wait and the skipped how-to', () => {
    const { reports, go, wait } = setup();
    go(menu, howto(20), searching);
    wait(4200);
    go(connecting, countdown, versus, end('won'));
    expect(reports).toEqual([
      expect.objectContaining({ t: 'match', mid: 'abc123', n: 0, kind: 'public', lang: 'es', end: 'won', wait: 4200, howto: 'skipped', rtt: 42, dur: 60, pace: 2.5, wpm: 30, acc: 0.75, peak: 4, lives: 0, missed: ['nebula'], attacks: DETAILS.attacks }),
    ]);
  });

  it('the how-to that ran out counts as auto', () => {
    const { reports, go } = setup();
    go(menu, howto(0), searching, countdown, versus, end('lost'));
    expect(reports[0]).toMatchObject({ howto: 'auto', end: 'lost' });
  });

  it('a Rematch is Match 1 on the same connection, with no wait; the offer counts as played', () => {
    const { reports, go } = setup();
    go(menu, howto(5), searching, countdown, versus, end('won'), countdown, versus, end('peace'));
    expect(reports.map((r) => r.t)).toEqual(['match', 'rematch', 'match']);
    expect(reports[1]).toMatchObject({ t: 'rematch', mid: 'abc123', n: 0, out: 'played' });
    expect(reports[2]).toMatchObject({ n: 1, wait: null, howto: null, end: 'peace' });
  });

  it('the opponent leaving mid-Match, and closing the tab, are endings too', () => {
    const left = setup();
    left.go(menu, howto(5), searching, countdown, versus, { screen: 'opponentLeft', during: 'match', youWin: true, keptDropping: false, kind: 'public' });
    expect(left.reports[0]).toMatchObject({ end: 'opponentLeft' });

    const quit = setup();
    quit.go(menu, howto(5), searching, countdown, versus);
    quit.tracker.pageHidden();
    expect(quit.reports[0]).toMatchObject({ end: 'quit' });
    quit.tracker.pageHidden();
    expect(quit.reports).toHaveLength(1);
  });

  it('counts the Shot checks during the Match', () => {
    const { tracker, reports, go } = setup();
    go(menu, howto(5), searching, countdown, versus);
    tracker.shotAudit('invalid_attack');
    tracker.shotAudit('near_miss');
    tracker.shotAudit('near_miss');
    go(end('won'));
    expect(reports[0]).toMatchObject({ invalid: 1, near: 2 });
  });
});

describe('the power-ups of a Match', () => {
  const play = (powerUps: MatchDetails['powerUps']) => {
    const { reports, go, setPowerUps } = setup();
    setPowerUps(powerUps);
    go(menu, howto(5), searching, countdown, versus, end('won'));
    return reports[0];
  };

  it('how many I won and the ones I used, in order', () => {
    expect(play({ won: 3, used: ['ink', 'rocket', 'ink'] })).toMatchObject({ t: 'match', pw: 3, pu: ['ink', 'rocket', 'ink'] });
  });

  it('a very long Match keeps the first 40', () => {
    const used = Array.from({ length: 45 }, (_, i) => POWER_UP_IDS[i % POWER_UP_IDS.length]);
    expect(play({ won: 50, used })).toMatchObject({ pw: 50, pu: used.slice(0, 40) });
  });
});

describe('the Rematch offer', () => {
  const settle = (...offers: RematchState[]) => {
    const { reports, go } = setup();
    go(menu, howto(5), searching, countdown, versus, ...offers.map((o) => end('won', o)), menu);
    return reports.find((r) => r.t === 'rematch');
  };
  it('declined, expired, opponent gone, or nobody proposed', () => {
    expect(settle({ status: 'notice', notice: 'declined', noticeSecondsLeft: 2, secondsLeft: 5, closes: true }, { status: 'closed' })).toMatchObject({ out: 'declined' });
    expect(settle({ status: 'waiting', answerSecondsLeft: 5, secondsLeft: 5 }, { status: 'notice', notice: 'noAnswer', noticeSecondsLeft: 2, secondsLeft: 0, closes: true })).toMatchObject({ out: 'expired' });
    expect(settle({ status: 'opponentLeft' })).toMatchObject({ out: 'left' });
    expect(settle({ status: 'available', secondsLeft: 3 }, { status: 'closed' })).toMatchObject({ out: 'closed' });
  });
});

describe('Matchmaking', () => {
  it('leaving the search reports a give-up with the wait', () => {
    const { reports, go, wait } = setup();
    go(menu, howto(5), searching);
    wait(30_000);
    go(menu);
    expect(reports).toEqual([{ t: 'mm', kind: 'public', lang: 'es', wait: 30_000, why: 'left' }]);
  });

  it('servers going to rest while searching', () => {
    const { reports, go } = setup();
    go(menu, howto(5), searching, { ...menu, serversResting: true });
    expect(reports[0]).toMatchObject({ t: 'mm', why: 'resting' });
  });

  it('a connection failing after the pairing is not a give-up', () => {
    const { reports, go } = setup();
    go(menu, howto(5), searching, connecting, { screen: 'error', reason: 'connectFailed', kind: 'public' });
    expect(reports).toEqual([]);
  });
});

describe('Practice', () => {
  it('reports the run when it ends', () => {
    const { reports, go } = setup();
    go(menu, { screen: 'starting', mode: 'practice' }, practice, { screen: 'end', mode: 'practice', result: 'practiceOver' });
    expect(reports).toEqual([expect.objectContaining({ t: 'practice', rid: 'run123', lang: 'es', dur: 80, active: 70, wpm: 34.3, missed: ['casa'], calib: 3 })]);
  });

  const only = (reports: MetricRecord[], t: MetricRecord['t']) => reports.filter((r) => r.t === t);

  it('Classic says so, with nothing about winning or power-ups', () => {
    const { reports, go } = setup();
    const r = run('classic');
    go(menu, r.starting, r.playing, r.end('practiceOver'));
    expect(reports).toEqual([expect.objectContaining({ t: 'practice', run: 'classic', won: null, wq: false, pw: null, pu: null })]);
  });

  it('with power-ups: who won and the power-ups, as Practice and never as a Match', () => {
    const { reports, go, setPracticePowerUps } = setup();
    setPracticePowerUps({ won: 3, used: ['ink', 'rocket'] });
    const r = run('powerUps');
    go(menu, r.starting, r.playing, r.end('won'), r.starting, r.playing, r.end('lost'), menu);
    expect(reports).toEqual([
      expect.objectContaining({ t: 'practice', run: 'powerUps', won: true, wq: false, pw: 3, pu: ['ink', 'rocket'] }),
      expect.objectContaining({ t: 'practice', run: 'powerUps', won: false }),
    ]);
  });

  it('a very long run keeps the first 40 power-ups used', () => {
    const { reports, go, setPracticePowerUps } = setup();
    setPracticePowerUps({ won: 50, used: Array(45).fill('ink') });
    const r = run('powerUps');
    go(menu, r.starting, r.playing, r.end('won'));
    expect(reports[0]).toMatchObject({ pw: 50, pu: Array(40).fill('ink') });
  });

  it('left with Esc: reported, nobody won', () => {
    const { reports, go } = setup();
    const r = run('powerUps');
    go(menu, r.starting, r.playing, menu);
    expect(reports).toEqual([expect.objectContaining({ t: 'practice', won: null })]);
  });

  it('an opponent interrupting it: reported once, unfinished, with a search open', () => {
    const { reports, go } = setup();
    const r = run('powerUps', PUBLIC);
    go(menu, howto(5), searching, r.starting, r.playing, searching, connecting, countdown, versus, end('won'));
    expect(only(reports, 'practice')).toEqual([expect.objectContaining({ run: 'powerUps', won: null, wq: true })]);
    expect(only(reports, 'match')).toHaveLength(1);
  });

  it('the tab closing: reported once, also when the page comes back and the run goes on', () => {
    const { tracker, reports, go } = setup();
    const r = run('powerUps', PUBLIC);
    go(menu, howto(5), searching, r.starting, r.playing);
    tracker.pageHidden();
    tracker.pageHidden();
    expect(reports).toEqual([expect.objectContaining({ t: 'practice', won: null, wq: true })]);
    go(r.end('won'));
    expect(reports).toHaveLength(1);
    go(r.starting, r.playing, r.end('lost'));
    expect(only(reports, 'practice')).toHaveLength(2);
  });

  it('the tab closing on the results reports nothing more', () => {
    const { tracker, reports, go } = setup();
    const r = run('classic');
    go(menu, r.starting, r.playing, r.end('practiceOver'));
    tracker.pageHidden();
    expect(reports).toHaveLength(1);
  });
});

describe('Practice while a search is open', () => {
  const waiting = run('classic', PUBLIC);
  const alone = run('classic');
  const giveUps = (reports: MetricRecord[]) => reports.filter((r) => r.t === 'mm');

  it('is one search: practising is no give-up, and the wait covers all of it, with the how-to choice', () => {
    const { reports, go, wait } = setup();
    go(menu, howto(20), searching);
    wait(4000);
    go(waiting.starting, waiting.playing);
    wait(60_000);
    go(waiting.end('practiceOver'), waiting.starting, waiting.playing);
    wait(10_000);
    go(searching);
    wait(1000);
    go(connecting, countdown, versus, end('won'));
    expect(giveUps(reports)).toEqual([]);
    expect(reports.find((r) => r.t === 'match')).toMatchObject({ wait: 75_000, howto: 'skipped' });
  });

  it('an opponent found from the run itself', () => {
    const { reports, go, wait } = setup();
    go(menu, howto(0), searching, waiting.starting, waiting.playing);
    wait(8000);
    go(countdown, versus, end('won'));
    expect(giveUps(reports)).toEqual([]);
    expect(reports.find((r) => r.t === 'match')).toMatchObject({ wait: 8000, howto: 'auto' });
  });

  it('back on the waiting screen, then leaving: one give-up with the whole wait', () => {
    const { reports, go, wait } = setup();
    go(menu, howto(5), searching);
    wait(1000);
    go(waiting.starting, waiting.playing);
    wait(2000);
    go(searching);
    wait(3000);
    go(menu);
    expect(giveUps(reports)).toEqual([{ t: 'mm', kind: 'public', lang: 'es', wait: 6000, why: 'left' }]);
  });

  it('leaving from the results', () => {
    const { reports, go, wait } = setup();
    go(menu, howto(5), searching, waiting.starting, waiting.playing, waiting.end('practiceOver'));
    wait(5000);
    go(menu);
    expect(giveUps(reports)).toEqual([expect.objectContaining({ wait: 5000, why: 'left' })]);
  });

  it('the search failing', () => {
    const { reports, go } = setup();
    go(menu, howto(5), searching, waiting.starting, waiting.playing, searching, { screen: 'error', reason: 'connectFailed', kind: 'public' });
    expect(giveUps(reports)).toEqual([expect.objectContaining({ why: 'error' })]);
  });

  it('servers going to rest: the search ends there and then, the run goes on and is reported at its own end', () => {
    const { reports, go, wait } = setup();
    go(menu, howto(5), searching, waiting.starting, waiting.playing);
    wait(7000);
    go(alone.playing);
    expect(reports).toEqual([expect.objectContaining({ t: 'mm', wait: 7000, why: 'resting' })]);
    wait(9000);
    go(alone.end('practiceOver'), { ...menu, serversResting: true });
    expect(reports.map((r) => r.t)).toEqual(['mm', 'practice']);
    expect(reports[1]).toMatchObject({ wq: false });
  });

  it('a search begun from the run: the wait starts there, with no how-to', () => {
    const { reports, go, wait } = setup();
    go(menu, howto(20), searching, menu, alone.starting, alone.playing);
    wait(30_000);
    go(waiting.playing);
    wait(12_000);
    go(waiting.end('practiceOver'));
    wait(3000);
    go(searching, connecting, countdown, versus, end('won'));
    expect(giveUps(reports)).toHaveLength(1); // the first search, left
    expect(reports.find((r) => r.t === 'practice')).toMatchObject({ wq: true });
    expect(reports.find((r) => r.t === 'match')).toMatchObject({ kind: 'public', wait: 15_000, howto: null });
  });

  it('a Private wait: its Invite link arriving changes nothing', () => {
    const { reports, go, wait } = setup();
    go(menu, { ...howto(5), kind: 'private' } as FlowState, { ...searching, kind: 'private' } as FlowState);
    wait(1000);
    go(run('powerUps', { kind: 'private' }).playing, run('powerUps', { kind: 'private', inviteLink: 'https://x/#/m/a' }).playing);
    expect(reports).toEqual([]);
    wait(1000);
    go(menu);
    expect(giveUps(reports)).toEqual([expect.objectContaining({ kind: 'private', wait: 2000 })]);
  });
});

describe('the sound snapshot', () => {
  it('a Match and a Practice run carry the sound settings: mute, master, Effects, Music, Key clicks', () => {
    const { reports, go } = setup();
    go(menu, howto(5), searching, countdown, versus, end('won'), menu, { screen: 'starting', mode: 'practice' }, practice, { screen: 'end', mode: 'practice', result: 'practiceOver' });
    const snapshot = { mute: false, vol: 0.8, fx: 1, mus: 0.4, kc: true };
    expect(reports.filter((r) => r.t === 'match' || r.t === 'practice')).toEqual([expect.objectContaining({ t: 'match', ...snapshot }), expect.objectContaining({ t: 'practice', ...snapshot })]);
  });

  it('is read when the record is sent: a change during the run shows', () => {
    const { reports, go, setSound } = setup();
    go(menu, { screen: 'starting', mode: 'practice' }, practice);
    setSound({ master: 0.55, effects: 0.3, music: 0, keyClicks: false, muted: true });
    go({ screen: 'end', mode: 'practice', result: 'practiceOver' });
    expect(reports[0]).toMatchObject({ mute: true, vol: 0.55, fx: 0.3, mus: 0, kc: false });
  });

  it('the other records stay without it', () => {
    const { reports, go } = setup();
    go(menu, howto(5), searching, menu);
    expect(reports[0]).not.toHaveProperty('mute');
  });
});

describe('connection attempts', () => {
  it('a failure keeps its ICE timeline and the candidates each side offered, but never the addresses', () => {
    const { tracker, reports } = setup();
    const record: ConnectionRecord = {
      role: 'guest', iceTimeline: [{ atMs: 300, state: 'checking' }, { atMs: 9000, state: 'failed' }], gatherMs: 200, pairType: null, connectMs: null,
      failure: 'iceFailed', browser: 'Safari', candidates: { local: { host: 2, srflx: 0, relay: 0 }, remote: { host: 1, srflx: 1, relay: 0 } },
      // The IPs go to the match item (a day), never to the logs (months).
      ice: { fail: 'iceFailed', ms: 9000, ice: 'failed', gathering: 'complete', pairs: [],
        cands: [{ side: 'remote', type: 'srflx', address: '203.0.113.7', port: 5000, protocol: 'udp' }] },
    };
    tracker.connection(record, { matchId: 'abc123', kind: 'private' });
    expect(reports).toEqual([
      { t: 'p2p', mid: 'abc123', kind: 'private', role: 'guest', ok: false, fail: 'iceFailed', pair: null, ms: null, gather: 200,
        ice: [{ s: 'checking', ms: 300 }, { s: 'failed', ms: 9000 }], cand: { lh: 2, ls: 0, lr: 0, rh: 1, rs: 1, rr: 0 } },
    ]);
  });
});
