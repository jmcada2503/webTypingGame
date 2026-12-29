interface ControlLike {
  readonly disposed: boolean;
  disconnect(param: unknown): unknown;
}
interface NoteLike {
  frequency: unknown;
  detune: unknown;
  onended: (note: NoteLike) => void;
}
/** The parts of Tone.js's Oscillator used here (`_start` and `_oscillator` are its own: check this when updating Tone.js). */
export interface OscillatorLike {
  frequency: ControlLike;
  detune: ControlLike;
  _oscillator: NoteLike | null;
  _start(time: number): void;
}

const done = new WeakSet<object>();

/**
 * Tone.js connects an instrument's pitch controls to a new oscillator for every note and never disconnects them. Firefox then
 * keeps every note ever played and goes on computing them: after some minutes the sound can't keep up and crackles. So each
 * note is disconnected when it ends.
 */
export function freeFinishedNotes(Oscillator: { prototype: unknown }) {
  const proto = Oscillator.prototype as OscillatorLike;
  if (done.has(proto)) return;
  done.add(proto);
  const start = proto._start;
  proto._start = function (time) {
    start.call(this, time);
    const note = this._oscillator;
    if (!note) return;
    const { onended } = note;
    note.onended = (ended) => {
      for (const control of ['frequency', 'detune'] as const) if (!this[control].disposed) this[control].disconnect(note[control]);
      onended(ended);
    };
  };
}
