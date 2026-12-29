import type { PlaySound } from '../audio/sounds';
import type { ScreenFlow } from '../flow/ScreenFlow';
import type { TextGrid } from '../render/AsciiRenderer';
import { COLS, blink, box, centered, put, twoTone, wrap } from './draw';
import { GAME_NAME, MENU_ITEMS, PRACTICE_KINDS, SEARCH_ANSWERS, SPONSOR_LINK, moveSelection, placeholderOnline, type OnlineCounts, usableSelection } from './content';
import { optionColor, picker } from './practiceOptions';
import type { Screen } from './Screen';
import { act, moved, silent } from './screenSound';
import type { SoundSettings } from '../audio/soundSettings';
import type { SoundPanel } from './soundPanel';
import { drawSoundHints, drawSoundPanel } from './soundPanelDraw';

/** The menu's way into the sound settings: the panel (its keys, its state) and the settings it edits. */
export interface MenuSound {
  panel: SoundPanel;
  settings: () => SoundSettings;
}

const ICONS: Record<(typeof MENU_ITEMS)[number]['key'], string[]> = {
  practice: ['  .---.  ', ' ( (+) ) ', "  '---'  "],
  public: [' /\\   /\\ ', '/__\\ /__\\', '   VS    '],
  private: ['  .---.  ', ' | LINK | ', "  '---'  "],
};
const POWER_UPS_ICON = ['  \\ | /  ', ' -- * -- ', '  / | \\  '];
const COPIED_SECONDS = 1.6;
const FOOTER_KEYS = 'ARROWS OR H J K L CHOOSE   ENTER CONFIRM   TAB LANGUAGE   1-3 JUMP   S SPONSOR';
const CHOICE_FOOTER_KEYS = 'ARROWS OR H J K L CHOOSE   ENTER CONFIRM   1-2 PICK   ESC OR Q BACK   TAB LANGUAGE   S SPONSOR';
/** The fullscreen hint ends at this column, clear of the screen's rounded corner. */
const FULLSCREEN_HINT_RIGHT = COLS - 16;

/**
 * The approved main menu (layout B): three cards, language, online counts, a sponsor note or the resting panel.
 * Practice opens two questions in place of the cards: which kind, and whether to look for a real opponent meanwhile.
 * The fullscreen key is shown big at the top right, in yellow and pulsing until the page is fullscreen.
 */
export function menuScreen(flow: ScreenFlow, copyText: (s: string) => void, onlineCounts: (t: number) => OnlineCounts = placeholderOnline, fullscreen: () => boolean = () => false, sound: MenuSound | null = null, play: PlaySound = silent): Screen {
  let sel = 0;
  let copiedAt = -99;
  /** The Practice question that is open. */
  let step: 'kind' | 'search' | null = null;
  /** Read from the flow, not from the drawn state: that one can lag a frame behind. */
  const restingNow = () => {
    const s = flow.state();
    return s.screen === 'menu' && s.serversResting;
  };
  const langName = () => (flow.language() === 'en' ? 'ENGLISH' : 'SPANISH');
  const copySponsor = (t: number) => {
    copiedAt = t;
    copyText(SPONSOR_LINK);
  };
  /** Menu time is the screen clock; remembered from the last draw so key presses can stamp "copied". */
  let now = 0;

  const start = (search: boolean) => act(flow, play, 'menuConfirm', () => flow.practise(PRACTICE_KINDS[kinds.sel].kind, search));
  const kinds = picker(PRACTICE_KINDS.length, play, () => {
    if (restingNow()) return start(false); // no one can be looked for: nothing to ask
    step = 'search';
    answers.reset();
    play('menuConfirm');
  });
  const answers = picker(SEARCH_ANSWERS.length, play, (i) => start(SEARCH_ANSWERS[i].search));

  /** A menu card: Practice opens its choice, the others start. */
  function pick(i: number) {
    if (MENU_ITEMS[i].key !== 'practice') return act(flow, play, 'menuConfirm', () => flow.choose(MENU_ITEMS[i].key));
    step = 'kind';
    kinds.reset();
    play('menuConfirm');
  }

  /** The open question and its two answers, side by side. */
  function drawChoice(text: TextGrid, t: number) {
    const kind = PRACTICE_KINDS[kinds.sel];
    const iconOf = (k: string) => (k === 'classic' ? ICONS.practice : POWER_UPS_ICON);
    const [title, question, options, sel] =
      step === 'search'
        ? [` PRACTICE ${kind.label.slice(4)} `, 'SEARCH FOR A REAL OPPONENT WHILE YOU PLAY?', SEARCH_ANSWERS.map((a) => ({ ...a, icon: a.search ? ICONS.public : iconOf(kind.kind) })), answers.sel]
        : [' PRACTICE ', 'HOW DO YOU WANT TO PRACTICE?', PRACTICE_KINDS.map((k) => ({ ...k, icon: iconOf(k.kind) })), kinds.sel];
    box(text, 6, 9, 116, 20, 'fg');
    put(text, 9, 9, title, 'yellow');
    centered(text, 11, question, 'fg');
    const w = 52;
    options.forEach((it, i) => {
      const c0 = 10 + i * 56;
      const on = i === sel;
      box(text, c0, 13, w, 14, optionColor(on, t));
      text.writeScaled(c0 + (w - it.label.length * 1.4) / 2, 15, it.label, 1.4, 'fg');
      it.icon.forEach((l, k) => put(text, c0 + (w - 9) / 2, 17 + k, l, 'fg'));
      it.desc.forEach((l, k) => put(text, c0 + (w - l.length) / 2, 21 + k, l, on ? 'fg' : 'dim'));
      if (on) put(text, c0 + (w - 7) / 2, 25, '[ENTER]', 'yellow');
    });
    centered(text, 27, '[ESC] BACK', 'dim');
  }

  function restingPanel(text: TextGrid, c0: number, row: number, w: number, t: number) {
    const body = wrap('THE MONTHLY BUDGET THAT PAYS FOR THE ONLINE SERVERS IS USED UP, SO ONLINE MATCHES ARE PAUSED UNTIL IT RENEWS ON THE 1ST. PRACTICE STILL WORKS.', w - 6);
    const ask = wrap('WANT TO HELP KEEP THE GAME RUNNING? YOU CAN SUPPORT IT ON GITHUB SPONSORS:', w - 6);
    box(text, c0, row, w, body.length + ask.length + 6, 'red');
    put(text, c0 + 3, row, ' SERVERS RESTING ', 'red');
    body.forEach((l, i) => put(text, c0 + 3, row + 2 + i, l, 'fg'));
    ask.forEach((l, i) => put(text, c0 + 3, row + 3 + body.length + i, l, 'dim'));
    const r = row + 3 + body.length + ask.length;
    put(text, c0 + 3, r, SPONSOR_LINK, 'yellow');
    const copied = t - copiedAt < COPIED_SECONDS;
    put(text, c0 + w - 3 - 22, r + 1, copied ? 'COPIED!' : '[S] COPY SPONSOR LINK', copied ? 'green' : 'fg');
  }

  function sponsorNote(text: TextGrid, c0: number, row: number, w: number, t: number) {
    box(text, c0, row, w, 5, 'dim');
    put(text, c0 + 3, row + 1, 'WANT TO HELP KEEP THE GAME RUNNING?', 'fg');
    put(text, c0 + 3, row + 2, 'YOU CAN SUPPORT IT ON GITHUB SPONSORS:', 'dim');
    put(text, c0 + 3 + 40, row + 2, SPONSOR_LINK, 'yellow');
    const copied = t - copiedAt < COPIED_SECONDS;
    put(text, c0 + w - 3 - 17, row + 3, copied ? 'COPIED!' : '[S] COPY LINK', copied ? 'green' : 'dim');
  }

  return {
    enter() {
      step = null;
    },
    draw(text, t, s) {
      if (s.screen !== 'menu') return;
      now = t;
      const resting = s.serversResting;
      if (resting && step === 'search') step = 'kind';
      sel = usableSelection(sel, resting);
      const online = onlineCounts(t);
      const mine = flow.language() === 'en' ? online.en : online.es;
      twoTone(text, 0.6, GAME_NAME[0], GAME_NAME[1], 5.5);
      centered(text, 7.2, 'TYPE FAST. DEFEND. ATTACK.', 'dim');
      const w = 36;
      if (step) drawChoice(text, t);
      else MENU_ITEMS.forEach((it, i) => {
        const c0 = 6 + i * 40;
        const off = resting && it.online;
        const on = i === sel && !off;
        box(text, c0, 9, w, 20, on ? (blink(t, 3) ? 'yellow' : 'fg') : 'dim');
        text.writeScaled(c0 + (w - [...it.label].length * 1.4) / 2, 11, it.label, 1.4, off ? 'dim' : 'fg');
        ICONS[it.key].forEach((l, k) => put(text, c0 + (w - 9) / 2, 15 + k, l, off ? 'dim' : 'fg'));
        wrap(it.desc, 30).forEach((l, k) => put(text, c0 + 3, 20 + k, l, on ? 'fg' : 'dim'));
        if (off) put(text, c0 + (w - 7) / 2, 25, 'RESTING', 'red');
        else if (it.online) put(text, c0 + 3, 25, `${mine} ${langName()} PLAYERS ONLINE`, 'fg');
        else put(text, c0 + 3, 25, 'NO ONE ELSE NEEDED', 'fg');
        if (on) put(text, c0 + (w - 7) / 2, 27, '[ENTER]', 'yellow');
      });
      centered(text, 31, `[TAB] LANGUAGE:  <  ${langName()}  >      ONLINE NOW ${online.total}  (ENGLISH ${online.en}   SPANISH ${online.es})`, 'fg');
      if (resting) restingPanel(text, 19, 33, 90, t);
      else sponsorNote(text, 19, 34, 90, t);
      centered(text, 43, `${step ? CHOICE_FOOTER_KEYS : FOOTER_KEYS}   F FULLSCREEN`, 'dim');
      // The fullscreen key stands out (top right, by the title) until it is used; once fullscreen it says how to leave.
      const fs = fullscreen() ? '[F] EXIT FULLSCREEN' : '[F] FULLSCREEN';
      text.writeScaled(FULLSCREEN_HINT_RIGHT - fs.length * 1.2, 2.2, fs, 1.2, fullscreen() ? 'dim' : blink(t, 1) ? 'yellow' : 'fg');
      if (sound) {
        drawSoundHints(text, t, sound.settings(), sound.panel.isOpen);
        if (sound.panel.isOpen) drawSoundPanel(text, t, sound.settings(), sound.panel.row);
      }
    },
    onKey(e, s) {
      if (s.screen !== 'menu') return;
      if (sound?.panel.onKey(e)) return; // the panel owns every key while it is open
      const k = e.key;
      const resting = restingNow();
      if (k === 'Tab') act(flow, play, 'language', () => flow.setLanguage(flow.language() === 'en' ? 'es' : 'en'));
      else if (k === 's' || k === 'S') {
        copySponsor(now);
        play('sponsor');
      } else if (step) {
        if (k === 'Escape' || k === 'q' || k === 'Q') {
          step = step === 'search' ? 'kind' : null;
          play('menuBack');
        } else (step === 'kind' ? kinds : answers).onKey(e);
      } else if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'l' || k === 'j') sel = moved(play, sel, moveSelection(sel, 1, resting));
      else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'h' || k === 'k') sel = moved(play, sel, moveSelection(sel, -1, resting));
      else if (k === 'Enter') pick(sel);
      else if (k === '1' || k === '2' || k === '3') {
        const i = Number(k) - 1;
        if (!(resting && MENU_ITEMS[i].online)) sel = i;
        pick(i);
      }
    },
  };
}
