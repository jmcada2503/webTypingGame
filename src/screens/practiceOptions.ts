import type { PlaySound } from '../audio/sounds';
import type { ScreenFlow } from '../flow/ScreenFlow';
import { runOf, type FlowState } from '../flow/types';
import type { PaletteColor, TextGrid } from '../render/AsciiRenderer';
import { PRACTICE_KINDS } from './content';
import { COLS, blink, put } from './draw';
import { act, moved, silent } from './screenSound';

const keyOf = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
const stepOf = (k: string) => (k === 'ArrowRight' || k === 'ArrowDown' || k === 'l' || k === 'j' ? 1 : k === 'ArrowLeft' || k === 'ArrowUp' || k === 'h' || k === 'k' ? -1 : 0);

/** The selected option of a row blinks between these two; the others are dim. */
export const optionColor = (on: boolean, t: number): PaletteColor => (on ? (blink(t, 3) ? 'yellow' : 'fg') : 'dim');
export const optionLabel = (label: string, on: boolean) => (on ? `> ${label} <` : `  ${label}  `);

/** Text centered on `row`, with the cells around it blanked (the victory sparks fly behind it). */
function centeredClear(text: TextGrid, row: number, s: string, color: PaletteColor) {
  const col = Math.round((COLS - s.length) / 2);
  text.fill(col - 2, row, s.length + 4, 1, ' ');
  put(text, col, row, s, color);
}

/** One of `n` options, with the same keys everywhere: arrows or hjkl and Enter, or its number. */
export function picker(n: number, play: PlaySound, onPick: (i: number) => void) {
  let sel = 0;
  const start = (i: number) => {
    sel = i;
    onPick(i);
  };
  return {
    get sel() {
      return sel;
    },
    reset() {
      sel = 0;
    },
    onKey(e: KeyboardEvent) {
      const k = keyOf(e);
      const step = stepOf(k);
      if (step) sel = moved(play, sel, (sel + step + n) % n);
      else if (e.repeat) return; // a key still held from the screen before must not start a run
      else if (k === 'Enter') start(sel);
      else if (Number(k) >= 1 && Number(k) <= n) start(Number(k) - 1);
    },
  };
}

/** Choosing Classic or With power-ups starts the run (on the waiting screen, where the search is already open). */
export const practicePicker = (flow: ScreenFlow, play: PlaySound = silent) => picker(PRACTICE_KINDS.length, play, (i) => act(flow, play, 'menuConfirm', () => flow.practise(PRACTICE_KINDS[i].kind)));

type OptionId = 'again' | 'find' | 'leave';
const NOTES = {
  public: 'STILL SEARCHING FOR AN OPPONENT...',
  private: 'STILL WAITING FOR YOUR FRIEND...',
  find: 'READY FOR A REAL OPPONENT? PRESS [1] AND KEEP PLAYING WHILE WE LOOK FOR ONE.',
};

/** The search that goes on behind a result, if there is one. */
export function searchNote(text: TextGrid, t: number, s: FlowState, row: number) {
  const wait = runOf(s)?.wait;
  if (wait) centeredClear(text, row, NOTES[wait.kind], blink(t, 1) ? 'yellow' : 'fg');
  return !!wait;
}

/** Under both Practice results: play again, look for a real opponent, and the way out; then a line about the search. */
export function practiceResultMenu(flow: ScreenFlow, play: PlaySound = silent) {
  let picked: OptionId = 'again';
  const options = (s: FlowState): { id: OptionId; label: string }[] => {
    const wait = runOf(s)?.wait;
    return [
      { id: 'again', label: 'PLAY AGAIN' },
      ...(!wait && flow.canSearch() ? [{ id: 'find' as const, label: 'FIND A REAL OPPONENT' }] : []),
      { id: 'leave', label: wait ? 'BACK TO WAITING' : 'MENU' },
    ];
  };
  /** An option that is gone (the search is now open, or the servers rest) falls back to playing again. */
  const selected = (list: { id: OptionId }[]) => Math.max(0, list.findIndex((o) => o.id === picked));
  const find = () => act(flow, play, 'menuConfirm', () => flow.searchWhilePractising());

  return {
    reset() {
      picked = 'again';
    },

    draw(text: TextGrid, t: number, s: FlowState, row: number) {
      const list = options(s);
      const sel = selected(list);
      const labels = list.map((o, i) => optionLabel(o.label, i === sel));
      const gap = 8;
      let x = Math.round((COLS - labels.reduce((n, l) => n + l.length, 0) - gap * (labels.length - 1)) / 2);
      text.fill(x - 2, row, COLS - 2 * (x - 2), 1, ' ');
      labels.forEach((l, i) => {
        put(text, x, row, l, optionColor(i === sel, t));
        x += l.length + gap;
      });
      if (!searchNote(text, t, s, row + 4) && flow.canSearch()) centeredClear(text, row + 4, NOTES.find, 'green');
    },

    onKey(e: KeyboardEvent, s: FlowState) {
      const k = keyOf(e);
      const list = options(s);
      const sel = selected(list);
      const step = stepOf(k);
      if (step) picked = list[moved(play, sel, (sel + step + list.length) % list.length)].id;
      else if (k === '1') find();
      else if (k === 'q') act(flow, play, 'menuBack', () => flow.leavePractice());
      else if (k === 'Enter') {
        const id = list[sel].id;
        if (id === 'find') find();
        else act(flow, play, 'menuConfirm', () => (id === 'again' ? flow.playAgain() : flow.leavePractice()));
      }
    },
  };
}
