import { POWER_UP_IDS, type PowerUpId } from '../powerups/types';
import type { NetEvent, WordKey } from './types';

/** Longest word a message may carry: longer than any in the lists, short enough to never hurt. */
const WORD_MAX = 40;
const LIVES_MAX = 3;
/** Extra words of a Triple shot (`4.1`) and words sent by a power-up (`t7`). */
const KEY = /^(\d{1,9}\.[1-9]|t\d{1,6})$/;
const SLOWEST = 3;

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNumber = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && x >= min && x <= max;
const isInteger = (x: unknown, min: number, max: number): x is number => isNumber(x, min, max) && Number.isInteger(x);
const isWord = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= WORD_MAX;
const isIndex = (x: unknown): x is number => isInteger(x, 0, 1e9);
const isTextKey = (x: unknown): x is string => typeof x === 'string' && KEY.test(x);
const isKey = (x: unknown): x is WordKey => isIndex(x) || isTextKey(x);
const isPowerUp = (x: unknown): x is PowerUpId => POWER_UP_IDS.includes(x as PowerUpId);

/** Is this Shot well formed? (`ShotVerifier` checks the rest.) */
const isShot = (e: Record<string, unknown>) => isIndex(e.i) && isNumber(e.t, 0, 1e9) && isWord(e.word);

/**
 * A message from the opponent, checked: exactly the fields its type has, each in range; null for anything else. What
 * arrives is whatever the other browser sent, so nothing is taken for granted here. Whether it makes sense in this Match
 * (is that word flying?) is checked where it is used. A malformed Shot is let through as it is when `shots` is 'any': the
 * seed check rejects it and reports it.
 */
export function readNetEvent(raw: unknown, shots: 'any' | 'wellFormed' = 'wellFormed'): NetEvent | null {
  if (!isObject(raw)) return null;
  const e = raw;
  switch (e.type) {
    case 'shot':
      return shots === 'any' || isShot(e) ? { type: 'shot', i: e.i as number, t: e.t as number, word: e.word as string } : null;
    case 'defended':
      return isKey(e.i) ? { type: 'defended', i: e.i } : null;
    case 'hit':
      return isKey(e.i) && isInteger(e.lives, 0, LIVES_MAX) ? { type: 'hit', i: e.i, lives: e.lives } : null;
    case 'presence':
      return isNumber(e.idleFor, 0, 1e9) && isNumber(e.pace, 0, 1000) ? { type: 'presence', idleFor: e.idleFor, pace: e.pace } : null;
    case 'peace':
      return { type: 'peace' };
    case 'power':
      return isPowerUp(e.id) ? { type: 'power', id: e.id } : null;
    case 'word':
      return isKey(e.i) && isPowerUp(e.by) && (e.now === 'gone' || e.now === 'stopped' || e.now === 'cracked') ? { type: 'word', i: e.i, now: e.now, by: e.by } : null;
    case 'throw':
      return isTextKey(e.i) && isWord(e.word) && isInteger(e.lives, 1, 2) && isPowerUp(e.power) && isNumber(e.slow, 1, SLOWEST)
        ? { type: 'throw', i: e.i, word: e.word, lives: e.lives, power: e.power, slow: e.slow }
        : null;
    case 'back':
      return isTextKey(e.i) && isKey(e.from) ? { type: 'back', i: e.i, from: e.from } : null;
    case 'lives':
      return isInteger(e.lives, 1, LIVES_MAX) ? { type: 'lives', lives: e.lives } : null;
    case 'fx':
      return isPowerUp(e.id) && isWord(e.name) && isObject(e.data) ? { type: 'fx', id: e.id, name: e.name, data: e.data } : null;
    default:
      return null;
  }
}
