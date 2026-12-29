// EXTRA LIFE: the repair crew, two workers with hammers and their boss, drawn as text.
import type { TextGrid } from '../../../render/AsciiRenderer';
import { END, FIXED, FLEE, HITS, JUMP, LEAVE, RUN_IN } from './timing';

/** Four lines each, the body on the third character. They face right. */
const UP = ['  n T', '  o/ ', ' /|  ', ' / \\ '];
const DOWN = ['  n   ', '  o   ', ' /|\\_ ', ' / \\ T'];
const RUN = [
  ['  n T', '  o/ ', ' /|  ', ' / > '],
  ['  n T', '  o/ ', ' <|  ', '  |\\ '],
];
const FLEEING = [
  ['  n  ', ' \\o/ ', '  |  ', ' / > '],
  ['  n  ', ' \\o/ ', '  |  ', '  |\\ '],
];
const CHEER = ['  n  ', ' \\o/ ', '  |  ', ' / \\ '];
const REST = ['  n  ', '  o  ', ' /|\\ ', ' / \\ '];
/** The boss: hands on hips, tapping a foot. */
const BOSS = [
  ['  n  ', '  o  ', ' <|> ', ' / \\ '],
  ['  n  ', '  o  ', ' <|> ', ' / |_'],
];
const TUCK = ['  n  ', ' \\o/ ', '  |  ', '  >> '];

const FLIP: Record<string, string> = { '/': '\\', '\\': '/', '<': '>', '>': '<', '[': ']', ']': '[' };
const TOOLS = 'nT';

/** One figure standing on (col, row): `col` is its body, `row` the line under its feet. */
function figure(text: TextGrid, sprite: string[], col: number, row: number, scale: number, facing: 1 | -1) {
  sprite.forEach((line, i) => {
    const y = row - (sprite.length - i) * scale;
    const at = (k: number) => col + ((k - 2) * facing - 0.5) * scale;
    // Black behind the whole line, or the console and the smoke show through and nobody sees who it is.
    const used = [...line].flatMap((ch, k) => (ch === ' ' ? [] : [at(k)]));
    const left = Math.min(...used) - 0.5;
    text.fill(Math.floor(left), Math.floor(y), Math.ceil(Math.max(...used) + scale + 0.5 - left), Math.ceil(scale), ' ');
    [...line].forEach((ch, k) => {
      if (ch !== ' ') text.writeScaled(at(k), y, facing < 0 ? (FLIP[ch] ?? ch) : ch, scale, TOOLS.includes(ch) ? 'yellow' : 'fg');
    });
  });
}

export interface CrewPlace {
  /** What they repair: its center and half its size, in grid cells. */
  col: number;
  row: number;
  halfWidth: number;
  halfHeight: number;
  scale: number;
  /** How far they run in from (and back to), in columns: left and right worker. */
  from: [number, number];
}

const ease = (k: number) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 2;

/** The whole crew at `age` seconds. `fled` = seconds since they were hit in the middle of the job, or null. */
export function drawCrew(text: TextGrid, place: CrewPlace, age: number, fled: number | null) {
  const { col, row, halfWidth, halfHeight, scale } = place;
  const top = row - halfHeight; // everyone stands on top of it, so it is never covered
  const away = fled !== null ? ease(fled / FLEE) : age >= LEAVE ? (age - LEAVE) / (END - LEAVE) : 1 - ease(age / RUN_IN);
  const step = Math.floor((fled ?? age) * 16) % 2;
  const leaving = fled !== null || age >= LEAVE;

  ([-1, 1] as const).forEach((side, i) => {
    const x = col + side * (halfWidth + scale * 3 + place.from[i] * away);
    if (leaving) return figure(text, (fled !== null ? FLEEING : RUN)[step], x, top, scale, side);
    const facing = -side as 1 | -1;
    if (age < RUN_IN) return figure(text, RUN[step], x, top, scale, facing);
    if (age >= FIXED) return figure(text, CHEER, x, top - hop(age + i * 0.09) * scale, scale, facing);
    // The hammer is down for a moment after each of this worker's own blows.
    const down = HITS.some((at, k) => k % 2 === i && age >= at && age < at + 0.09);
    figure(text, age > HITS[HITS.length - 1] + 0.09 ? REST : down ? DOWN : UP, x, top, scale, facing);
  });

  // The boss, in the middle.
  if (fled !== null) return figure(text, FLEEING[step], col, top - away * 7, scale, 1);
  if (age < RUN_IN) return figure(text, TUCK, col, top - away * 7, scale, 1);
  if (age < JUMP) return figure(text, BOSS[Math.floor(age * 8) % 2], col, top, scale, 1);
  if (age < FIXED) return figure(text, TUCK, col, top - Math.sin(((age - JUMP) / (FIXED - JUMP)) * Math.PI) * 1.8 * scale, scale, 1);
  if (age < LEAVE) return figure(text, CHEER, col, top, scale, 1);
  figure(text, RUN[step], col + away * (halfWidth + scale * 3 + place.from[1]), top, scale, 1);
}

const hop = (t: number) => Math.abs(Math.sin(t * 11)) * 0.9;
