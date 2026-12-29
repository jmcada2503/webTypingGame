import { describe, expect, test, vi } from 'vitest';
import { completeAudio } from './firefoxAudio';

const PARAMS = ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'];
/** A context whose AudioParams have `methods`, as each browser does. */
function context(listener: object, methods: object) {
  class Param {}
  Object.assign(Param.prototype, methods);
  const constants = vi.fn(() => ({ offset: new Param() }));
  const ctx = { listener, createConstantSource: constants, createGain: () => ({ gain: new Param() }) } as unknown as BaseAudioContext;
  return { ctx, constants, param: () => ctx.createGain().gain };
}

describe('what Tone.js needs of the browser', () => {
  test('Firefox: each param of the 3D listener gets a stand-in of its own', () => {
    const { ctx } = context({ setPosition() {} }, {});
    completeAudio(ctx);
    const params = PARAMS.map((p) => (ctx.listener as unknown as Record<string, unknown>)[p]);
    expect(params.every(Boolean)).toBe(true);
    expect(new Set(params).size).toBe(PARAMS.length);
  });

  test('Firefox: cutting a note short drops what comes later, not what is at that moment', () => {
    const cancelScheduledValues = vi.fn();
    const { ctx, param } = context({}, { cancelScheduledValues });
    completeAudio(ctx);
    param().cancelAndHoldAtTime(2);
    const [time] = cancelScheduledValues.mock.calls[0];
    expect(time).toBeGreaterThan(2);
    expect(time).toBeCloseTo(2, 4);
  });

  test('other browsers have it all: nothing is touched', () => {
    const own = Object.fromEntries(PARAMS.map((p) => [p, { own: p }]));
    const cancelAndHoldAtTime = () => {};
    const { ctx, constants, param } = context({ ...own }, { cancelAndHoldAtTime });
    completeAudio(ctx);
    expect(ctx.listener).toEqual(own);
    expect(constants).not.toHaveBeenCalled();
    expect(param().cancelAndHoldAtTime).toBe(cancelAndHoldAtTime);
  });
});
