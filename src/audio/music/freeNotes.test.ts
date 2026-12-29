import { describe, expect, test, vi } from 'vitest';
import { freeFinishedNotes, type OscillatorLike } from './freeNotes';

const signal = () => ({ disposed: false, disconnect: vi.fn() });
/** An instrument's oscillator as Tone.js has it: each note gets a node of its own. */
class Oscillator implements OscillatorLike {
  frequency = signal();
  detune = signal();
  _oscillator: OscillatorLike['_oscillator'] = null;
  ended = vi.fn();
  _start(time: number) {
    this._oscillator = { frequency: { time }, detune: { time }, onended: this.ended };
  }
}

describe('a finished note', () => {
  freeFinishedNotes(Oscillator);
  freeFinishedNotes(Oscillator); // a second start of the music changes nothing

  test('is let go of by its instrument when it ends, not before, and still ends as always', () => {
    const o = new Oscillator();
    o._start(1);
    const note = o._oscillator!;
    expect(o.frequency.disconnect).not.toHaveBeenCalled();
    note.onended(note);
    expect(o.frequency.disconnect).toHaveBeenCalledExactlyOnceWith(note.frequency);
    expect(o.detune.disconnect).toHaveBeenCalledExactlyOnceWith(note.detune);
    expect(o.ended).toHaveBeenCalledExactlyOnceWith(note);
  });

  test('that ends after the next one began lets go of its own node only', () => {
    const o = new Oscillator();
    o._start(1);
    const first = o._oscillator!;
    o._start(2);
    first.onended(first);
    expect(o.frequency.disconnect).toHaveBeenCalledExactlyOnceWith(first.frequency);
  });

  test('of an instrument that is gone needs nothing more', () => {
    const o = new Oscillator();
    o._start(1);
    o.frequency.disposed = o.detune.disposed = true;
    o._oscillator!.onended(o._oscillator!);
    expect(o.frequency.disconnect).not.toHaveBeenCalled();
    expect(o.ended).toHaveBeenCalledOnce();
  });
});
