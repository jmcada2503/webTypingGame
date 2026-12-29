import { expect, test } from 'vitest';
import { StickyBar } from './stickyBar';
import type { Bullet } from './types';

const bullet = (id: string, word: string, flight: number, lives = 1): Bullet => ({ id, word, flight, flightSeconds: 10, glow: false, lives, power: null, data: {}, warned: false });

const words = [bullet('a', 'planet', 0.5), bullet('b', 'moon', 0.3), bullet('c', 'star', 0.1)];

test('it starts under the nearest word', () => {
  expect(new StickyBar().next([bullet('a', 'planet', 0.2), bullet('b', 'moon', 0.5)], '')).toBe('b');
  expect(new StickyBar().next([], '')).toBeNull();
});

test('a faster word passing by does not take it', () => {
  const bar = new StickyBar();
  bar.next([bullet('a', 'planet', 0.5), bullet('b', 'moon', 0.3)], '');
  expect(bar.next([bullet('a', 'planet', 0.6), bullet('b', 'moon', 0.8)], '')).toBe('a');
});

test('while its word is being typed it shows the one after; once that word is destroyed it stays there', () => {
  const bar = new StickyBar();
  expect(bar.next(words, '')).toBe('a');
  expect(bar.next(words, 'pla')).toBe('b');
  expect(bar.next(words.slice(1), '')).toBe('b');
});

test('typing its word and giving up brings it back: it is still the nearest', () => {
  const bar = new StickyBar();
  bar.next(words, '');
  expect(bar.next(words, 'p')).toBe('b');
  expect(bar.next(words, '')).toBe('a');
  // The same with an Attack word that starts like the nearest word: "pilot" stops matching at the second letter.
  expect(bar.next(words, 'p')).toBe('b');
  expect(bar.next(words, 'pi')).toBe('a');
});

test('the one shown while typing is sticky too', () => {
  const bar = new StickyBar();
  bar.next(words, '');
  bar.next(words, 'p');
  expect(bar.next([bullet('a', 'planet', 0.5), bullet('b', 'moon', 0.3), bullet('c', 'star', 0.4)], 'pl')).toBe('b');
});

test('typing another word leaves it where it is', () => {
  const bar = new StickyBar();
  bar.next(words, '');
  expect(bar.next(words, 'mo')).toBe('a');
});

test('its word is gone: the nearest one left', () => {
  const bar = new StickyBar();
  bar.next(words, '');
  expect(bar.next([bullet('b', 'moon', 0.3), bullet('c', 'star', 0.4)], '')).toBe('c');
});

test('the only word flying has it until it is being typed', () => {
  const bar = new StickyBar();
  expect(bar.next([bullet('a', 'planet', 0.5)], '')).toBe('a');
  expect(bar.next([bullet('a', 'planet', 0.5)], 'p')).toBeNull();
  expect(bar.next([bullet('a', 'planet', 0.5)], '')).toBe('a');
});

test('three copies of one word: the bar goes to the next copy, not the one being typed', () => {
  const bar = new StickyBar();
  const copies = [bullet('a', 'moon', 0.5), bullet('b', 'moon', 0.4)];
  bar.next(copies, '');
  expect(bar.next(copies, 'mo')).toBe('b');
});

test('a Giant word only has it when no other word is flying', () => {
  const giant = bullet('g', 'constellation', 0.9, 2);
  const bar = new StickyBar();
  expect(bar.next([giant], '')).toBe('g');
  expect(bar.next([giant], 'con')).toBeNull();
  expect(bar.next([giant, bullet('a', 'moon', 0.1)], '')).toBe('a');
});
