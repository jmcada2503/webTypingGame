const LISTENER_PARAMS = ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'] as const;
/** Just after a moment: what is scheduled at the moment itself stays. */
const AFTER = 1e-6;

/** What Tone.js takes for granted and Firefox doesn't have. Without the first there is no music at all. Other browsers: nothing is touched. */
export function completeAudio(ctx: BaseAudioContext) {
  // Tone.js wraps the AudioParams of the 3D listener as soon as it starts. The game has no 3D sound, so any will do: ones
  // of nodes connected to nothing.
  for (const name of LISTENER_PARAMS) if (!ctx.listener[name]) Object.defineProperty(ctx.listener, name, { value: ctx.createConstantSource().offset });

  // To cut a note short. Tone.js only calls it with nothing scheduled later, and then sets the value to hold itself.
  const param = Object.getPrototypeOf(ctx.createGain().gain) as AudioParam;
  if (!param.cancelAndHoldAtTime) {
    param.cancelAndHoldAtTime = function (this: AudioParam, time: number) {
      return this.cancelScheduledValues(time + AFTER);
    };
  }
}
