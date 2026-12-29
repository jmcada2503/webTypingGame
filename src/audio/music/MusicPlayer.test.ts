import { beforeEach, describe, expect, test, vi } from 'vitest';

/**
 * A stand-in for Tone.js that only keeps time: which instrument was told to play, when, and in which order. The
 * real one needs a browser's audio. A real one-voice instrument must be told its notes in time order: a note
 * earlier than one already booked throws, or cancels the booked one.
 */
const tone = vi.hoisted(() => {
  const calls: { instrument: object; oneVoice: boolean; time: number }[] = [];
  const param = () => ({ value: 0, rampTo() {} });
  class Node {
    gain = param();
    frequency = param();
    connect() {
      return this;
    }
    start() {}
    stop() {}
  }
  /** Synths take (note, duration, time); noise has no note: (duration, time). */
  const instrument = (timeArg: number, oneVoice = true) =>
    class extends Node {
      triggerAttackRelease(...args: unknown[]) {
        calls.push({ instrument: this, oneVoice, time: args[timeArg] as number });
      }
    };
  const transport = {
    bpm: { value: 0 },
    PPQ: 192,
    seconds: 0,
    /** The audio clock when the loop is at its start (120 BPM: a beat is 0.5 s). */
    now: 0,
    sixteenth: (_time: number) => {},
    start() {},
    scheduleRepeat(cb: (time: number) => void) {
      transport.sixteenth = cb;
    },
    getTicksAtTime: (time: number) => time * 2 * 192,
    nextSubdivision: () => Math.ceil(transport.now / 0.5) * 0.5,
  };
  return { calls, transport, Node, instrument };
});

vi.mock('tone', () => ({
  getTransport: () => tone.transport,
  now: () => tone.transport.now,
  setContext() {},
  Gain: tone.Node,
  Filter: tone.Node,
  FeedbackDelay: tone.Node,
  Noise: tone.Node,
  Synth: tone.instrument(2),
  MonoSynth: tone.instrument(2),
  MembraneSynth: tone.instrument(2),
  NoiseSynth: tone.instrument(1),
  PolySynth: tone.instrument(2, false),
}));

import { MusicPlayer } from './MusicPlayer';
import type { MusicState } from './musicState';

const SIXTEENTH = 0.125;

beforeEach(() => {
  tone.calls.length = 0;
  tone.transport.now = 0;
});

/** Plays the loop for 6 s from the start of the Match, with `ending` coming just before beat `beat`. */
function playEnding(ending: MusicState, beat: number) {
  const player = new MusicPlayer({} as AudioNode);
  const go = (state: MusicState) => player.update(0, state, () => null, 1);
  go('match');
  const endsAt = beat * 0.5 - 0.01;
  let ended = false;
  for (let step = 0; step * SIXTEENTH < beat * 0.5 + 6; step++) {
    const time = step * SIXTEENTH;
    if (!ended && time > endsAt) {
      tone.transport.now = endsAt;
      go(ending);
      ended = true;
    }
    tone.transport.now = time;
    tone.transport.sixteenth(time);
  }
}

/** Notes a one-voice instrument was given earlier than one it already had. */
function outOfOrder() {
  const last = new Map<object, number>();
  return tone.calls.filter(({ instrument, oneVoice, time }) => {
    const before = last.get(instrument) ?? -1;
    last.set(instrument, Math.max(before, time));
    return oneVoice && time <= before;
  });
}

describe('endings over the running loop', () => {
  const beats = Array.from({ length: 16 }, (_, i) => i + 1);
  test.each(['endingWin', 'endingLose', 'endingPeace'] as const)('%s on any beat never gives an instrument a note earlier than one it already has', (ending) => {
    const late = beats.filter((beat) => {
      tone.calls.length = 0;
      playEnding(ending, beat);
      expect(tone.calls.length).toBeGreaterThan(50); // the loop really played
      return outOfOrder().length > 0;
    });
    expect(late).toEqual([]);
  });
});
