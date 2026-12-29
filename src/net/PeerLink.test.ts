import { describe, expect, it } from 'vitest';
import type { NetEvent } from '../match/types';
import { PeerLink, type LinkEvent, type WireMessage } from './PeerLink';
import { FakeNetwork, FakeTimers, shifted } from './testing';
import { wireOfChannel } from './rtc';

function setup(configure?: (net: FakeNetwork) => void) {
  const timers = new FakeTimers();
  const net = new FakeNetwork(timers);
  configure?.(net);
  const [chA, chB] = net.channelPair();
  const a = new PeerLink(wireOfChannel(chA), timers);
  const b = new PeerLink(wireOfChannel(chB), timers);
  const gotA: WireMessage[] = [];
  const gotB: WireMessage[] = [];
  const eventsA: LinkEvent[] = [];
  const eventsB: LinkEvent[] = [];
  a.onMessage((m) => gotA.push(m));
  b.onMessage((m) => gotB.push(m));
  a.onEvent((e) => eventsA.push(e));
  b.onEvent((e) => eventsB.push(e));
  return { timers, net, a, b, chA, chB, gotA, gotB, eventsA, eventsB };
}

const shot = (i: number): NetEvent => ({ type: 'shot', i, t: i, word: `w${i}` });

describe('delivery', () => {
  it('delivers events in order', () => {
    const { timers, a, gotB } = setup();
    a.send(shot(0));
    a.send(shot(1));
    a.send({ type: 'defended', i: 0 });
    timers.advance(100);
    expect(gotB).toEqual([shot(0), shot(1), { type: 'defended', i: 0 }]);
  });

  it('numbers every event with a sequence number and an id', () => {
    const { a, chA } = setup();
    a.send(shot(0));
    a.send(shot(1));
    const frames = chA.sent.filter((f) => (f as { k: string }).k === 'm') as { n: number; id: string }[];
    expect(frames.map((f) => f.n)).toEqual([1, 2]);
    expect(new Set(frames.map((f) => f.id)).size).toBe(2);
  });

  it('ignores a duplicate of an event it already delivered', () => {
    const { timers, a, chA, chB, gotB } = setup();
    a.send(shot(0));
    timers.advance(100);
    const duplicate = chA.sent.find((f) => (f as { k: string }).k === 'm');
    chB.onmessage?.({ data: JSON.stringify(duplicate) });
    chB.onmessage?.({ data: JSON.stringify(duplicate) });
    expect(gotB).toEqual([shot(0)]);
  });

  it('survives garbage on the wire', () => {
    const { chB, gotB, eventsB } = setup();
    chB.onmessage?.({ data: 'not json' });
    chB.onmessage?.({ data: '{"k":"zzz"}' });
    expect(gotB).toEqual([]);
    expect(eventsB).toEqual([]);
  });

  it('drops an event that is no message at all, and still delivers the next one', () => {
    const { chB, b, gotB } = setup();
    const heard: NetEvent[] = [];
    b.toMatchTransport().onEvent((e) => heard.push(e));
    chB.onmessage?.({ data: JSON.stringify({ k: 'm', id: 'x:1', n: 1, b: null }) });
    chB.onmessage?.({ data: JSON.stringify({ k: 'm', id: 'x:2', n: 2, b: shot(0) }) });
    expect(gotB).toEqual([shot(0)]);
    expect(heard).toEqual([shot(0)]);
  });

  it('lets every power-up message through to the Match', () => {
    const { timers, a, b } = setup();
    const heard: NetEvent[] = [];
    b.toMatchTransport().onEvent((e) => heard.push(e));
    const events: NetEvent[] = [
      { type: 'power', id: 'ink' },
      { type: 'word', i: 1, now: 'gone', by: 'bigbang' },
      { type: 'throw', i: 't0', word: 'planet', lives: 2, power: 'giant', slow: 1.7 },
      { type: 'back', i: 't1', from: 1 },
      { type: 'lives', lives: 2 },
      { type: 'fx', id: 'return', name: 'back', data: {} },
    ];
    events.forEach((e) => a.send(e));
    timers.advance(100);
    expect(heard).toEqual(events);
  });

  it('exposes only Match events to the Match', () => {
    const { timers, a, b } = setup();
    const matchEvents: NetEvent[] = [];
    b.toMatchTransport().onEvent((e) => matchEvents.push(e));
    a.send(shot(0));
    a.send({ type: 'rematch', message: 'propose' });
    a.send({ type: 'startAt', at: 5000 });
    a.toMatchTransport().send({ type: 'peace' });
    timers.advance(100);
    expect(matchEvents).toEqual([shot(0), { type: 'peace' }]);
  });

  it('keeps Match events that arrive before the Match listens, and hands them over once, in order', () => {
    const { timers, a, b } = setup();
    const transport = b.toMatchTransport();
    a.send(shot(0));
    a.send(shot(1));
    timers.advance(100);
    const first: NetEvent[] = [];
    const stop = transport.onEvent((e) => first.push(e));
    a.send(shot(2));
    timers.advance(100);
    stop();
    const second: NetEvent[] = [];
    transport.onEvent((e) => second.push(e));
    expect(first).toEqual([shot(0), shot(1), shot(2)]);
    expect(second).toEqual([]);
  });

  it('drops what was left of the last Match when a Rematch is agreed, but keeps what the new one sends', () => {
    const { timers, a, b } = setup();
    const transport = b.toMatchTransport();
    transport.onEvent(() => {})(); // the last Match listened, and is over
    a.send({ type: 'peace' });
    a.send({ type: 'rematch', message: 'accept' });
    a.send(shot(10_000));
    timers.advance(100);
    const next: NetEvent[] = [];
    transport.onEvent((e) => next.push(e));
    expect(next).toEqual([shot(10_000)]);
  });
});

describe('reliability: acks and resends', () => {
  it('carries a cumulative ack in the 2 s heartbeat', () => {
    const { timers, a, b, chB } = setup();
    a.send(shot(0));
    a.send(shot(1));
    timers.advance(2100);
    const heartbeats = chB.sent.filter((f) => (f as { k: string }).k === 'hb') as { ack: number }[];
    expect(heartbeats[0].ack).toBe(2);
    expect(b).toBeDefined();
  });

  it('resends a lost event until it is acked, delivering it exactly once', () => {
    let dropped = 0;
    const { timers, a, gotB } = setup((net) => {
      net.loseIf = (data, from) => {
        const lostFirstCopy = from === 'a' && data.includes('"k":"m"') && dropped++ < 1;
        return lostFirstCopy;
      };
    });
    a.send(shot(0));
    timers.advance(100);
    expect(gotB).toEqual([]);
    timers.advance(2100);
    expect(gotB).toEqual([shot(0)]);
    timers.advance(10_000);
    expect(gotB).toEqual([shot(0)]);
  });

  it('keeps events in order when an early one is lost and later ones arrive first', () => {
    let first = true;
    const { timers, a, gotB } = setup((net) => {
      net.loseIf = (data) => {
        if (first && data.includes('"n":1,')) {
          first = false;
          return true;
        }
        return false;
      };
    });
    a.send(shot(0));
    a.send(shot(1));
    a.send(shot(2));
    timers.advance(100);
    expect(gotB).toEqual([]);
    timers.advance(2100);
    expect(gotB).toEqual([shot(0), shot(1), shot(2)]);
  });

  it('copes with a slow network', () => {
    const { timers, a, gotB, eventsA, eventsB } = setup((net) => (net.latencyMs = 1500));
    a.send(shot(0));
    timers.advance(20_000);
    expect(gotB).toEqual([shot(0)]);
    expect(eventsA).toEqual([]);
    expect(eventsB).toEqual([]);
  });
});

describe('heartbeat, signal and grace', () => {
  it('stays quiet while the connection is healthy', () => {
    const { timers, eventsA, eventsB } = setup();
    timers.advance(60_000);
    expect(eventsA).toEqual([]);
    expect(eventsB).toEqual([]);
  });

  it('reports signal lost after 4 s of silence, and signal back when it returns', () => {
    const { timers, net, eventsA } = setup();
    timers.advance(1000);
    net.cut();
    timers.advance(3000);
    expect(eventsA).toEqual([]);
    timers.advance(2000);
    expect(eventsA).toEqual([{ type: 'signalLost' }]);
    net.heal();
    timers.advance(2500);
    expect(eventsA).toEqual([{ type: 'signalLost' }, { type: 'signalBack' }]);
  });

  it('gives up with graceExpired after 14 s of silence (4 s to notice, 10 s of grace)', () => {
    const { timers, net, a, eventsA } = setup();
    timers.advance(1000);
    net.cut();
    timers.advance(14_500);
    expect(eventsA.at(-1)).toEqual({ type: 'closed', error: 'graceExpired' });
    expect(() => a.send(shot(0))).not.toThrow();
  });

  it('does not give up if the signal comes back inside the grace', () => {
    const { timers, net, eventsA } = setup();
    net.cut();
    timers.advance(7000);
    net.heal();
    timers.advance(4000);
    expect(eventsA.map((e) => e.type)).toEqual(['signalLost', 'signalBack']);
  });

  it('counts an event unacked past the grace as a disconnect, even if their heartbeats still reach us', () => {
    const { timers, a, eventsA } = setup((net) => {
      net.loseIf = (_data, from) => from === 'a';
    });
    a.send(shot(0));
    timers.advance(15_000);
    expect(eventsA.at(-1)).toEqual({ type: 'closed', error: 'graceExpired' });
  });

  it('tells the other side when it closes cleanly: peerLeft', () => {
    const { timers, a, eventsA, eventsB } = setup();
    a.close();
    timers.advance(100);
    expect(eventsB).toEqual([{ type: 'closed', error: 'peerLeft' }]);
    expect(eventsA).toEqual([]);
  });

  it('treats a channel that closes underneath it as peerLeft', () => {
    const { timers, chA, eventsB } = setup();
    chA.close();
    timers.advance(100);
    expect(eventsB).toEqual([{ type: 'closed', error: 'peerLeft' }]);
  });

  it('stops all timers once closed', () => {
    const { timers, net, a, eventsA } = setup();
    a.close();
    net.cut();
    timers.advance(60_000);
    expect(eventsA).toEqual([]);
  });
});

describe('clock offset and startAt', () => {
  it('measures the other clock (Cristian) and the round trip', () => {
    const timers = new FakeTimers();
    const net = new FakeNetwork(timers);
    net.latencyMs = 40;
    const [chA, chB] = net.channelPair();
    const a = new PeerLink(wireOfChannel(chA), timers);
    // B's clock runs 5000 ms ahead of A's.
    const b = new PeerLink(wireOfChannel(chB), shifted(timers, 5000));
    timers.advance(2000);
    expect(a.rttMs).toBe(80);
    expect(a.clockOffsetMs).toBeCloseTo(5000, 0);
    expect(b.clockOffsetMs).toBeCloseTo(-5000, 0);
  });

  it('keeps the sample with the shortest round trip', () => {
    const timers = new FakeTimers();
    const net = new FakeNetwork(timers);
    let n = 0;
    net.latencyMs = 40;
    const [chA, chB] = net.channelPair();
    const a = new PeerLink(wireOfChannel(chA), timers);
    new PeerLink(wireOfChannel(chB), timers);
    // The first pings are slow, then the network settles.
    const originalSend = chA.send.bind(chA);
    chA.send = (data: string) => {
      if (data.includes('"ping"') && n++ < 2) net.latencyMs = 300;
      else net.latencyMs = 40;
      originalSend(data);
    };
    timers.advance(3000);
    expect(a.rttMs).toBe(80);
  });

  it('starts both Countdowns at the same moment', () => {
    const timers = new FakeTimers();
    const net = new FakeNetwork(timers);
    net.latencyMs = 60;
    const [chA, chB] = net.channelPair();
    const host = new PeerLink(wireOfChannel(chA), timers);
    const guest = new PeerLink(wireOfChannel(chB), shifted(timers, 7777));
    timers.advance(2000);

    let guestStart = 0;
    guest.onMessage((m) => {
      if (m.type === 'startAt') guestStart = guest.toLocalTime(m.at);
    });
    const hostStart = host.startIn(500);
    timers.advance(1000);

    // Same real moment, each in their own clock.
    expect(hostStart).toBe(timers.now() - 1000 + 500);
    expect(guestStart - 7777).toBeCloseTo(hostStart, 0);
  });
});
