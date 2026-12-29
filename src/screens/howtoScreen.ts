import type { PlaySound } from '../audio/sounds';
import type { ScreenFlow } from '../flow/ScreenFlow';
import type { PaletteColor, TextGrid } from '../render/AsciiRenderer';
import { COLS, blink, box, centered, put, twoTone } from './draw';
import { ICON, ICONS } from '../powerups/icons';
import type { PowerUp, PowerUpId } from '../powerups/types';
import { DEMO_ATTACK_WORD, DEMO_DEFEND_WORD, DEMO_GLOWING_WORD, howToDemo, powerUpDemo, wrapText } from './content';
import type { Screen } from './Screen';
import { act, moved, silent } from './screenSound';

const AUTO_SECONDS = 30;
/** Three panels side by side. */
const PANEL = { width: 38, height: 27, row: 6, cols: [5, 45, 85] } as const;
/** The power-ups the demo shows, in order: the easiest to understand, some for each side. */
const SHOWN: { id: PowerUpId; at: 'enemy' | 'me' }[] = [
  { id: 'ink', at: 'enemy' },
  { id: 'shield', at: 'me' },
  { id: 'rocket', at: 'enemy' },
  { id: 'freeze', at: 'me' },
  { id: 'bigbang', at: 'enemy' },
];

/** A word with its first `n` letters typed (`typed` color) and the rest in `rest`. */
function word(text: TextGrid, c: number, r: number, w: string, n: number, rest: PaletteColor, typed: PaletteColor) {
  put(text, c, r, w.slice(0, n), typed);
  put(text, c + n, r, w.slice(n), rest);
}

function prompt(text: TextGrid, c: number, r: number, typed: string, t: number, color: PaletteColor) {
  put(text, c, r, '>', 'dim');
  put(text, c + 2, r, typed, color);
  if (blink(t)) put(text, c + 2 + typed.length, r, '_', 'fg');
}

function miniScene(text: TextGrid, c0: number, r0: number, kind: 'defend' | 'attack', t: number) {
  const d = howToDemo(t);
  const w = PANEL.width;
  box(text, c0, r0, w, PANEL.height, 'dim');
  put(text, c0 + 3, r0, kind === 'defend' ? ' DEFEND ' : ' ATTACK ', kind === 'defend' ? 'yellow' : 'red');
  const cx = c0 + w / 2;
  put(text, cx - 1, r0 + 3, '<@>', kind === 'attack' && d.hit >= 0 && blink(t, 6) ? 'green' : 'fg');
  put(text, cx - 3, r0 + 15, '[ YOU ]', 'fg');
  if (kind === 'defend') {
    if (d.bulletOn) {
      const y = r0 + 5 + d.flight * 9;
      word(text, cx - 3, y, DEMO_DEFEND_WORD, d.defTyped, 'fg', 'green');
      put(text, cx, y + 1, 'v', 'dim');
    }
    if (d.boom >= 0) {
      put(text, cx - 4, r0 + 12, '* * * * *', 'yellow');
      put(text, cx - 4, r0 + 17, 'DESTROYED', 'green');
    }
    prompt(text, cx - 6, r0 + 19, DEMO_DEFEND_WORD.slice(0, d.defTyped), t, 'green');
    put(text, c0 + 4, r0 + 22, 'TYPE THE WORD FLYING AT YOU', 'fg');
    put(text, c0 + 4, r0 + 23, 'THEN PRESS ENTER', 'dim');
  } else {
    word(text, cx - 3, r0 + 13, DEMO_ATTACK_WORD, d.atkTyped, 'red', 'fg');
    if (d.shotOn) put(text, cx, r0 + 13 - d.shotFlight * 9, '^', 'yellow');
    if (d.hit >= 0 && d.hit < 0.7) put(text, cx + 3, r0 + 3, 'HIT!', 'green');
    prompt(text, cx - 6, r0 + 19, DEMO_ATTACK_WORD.slice(0, d.atkTyped), t, 'fg');
    put(text, c0 + 4, r0 + 22, 'TYPE YOUR RED WORD', 'fg');
    put(text, c0 + 4, r0 + 23, 'THEN PRESS ENTER TO FIRE', 'dim');
  }
}

/** Power-ups: a glowing word is typed, gives one, Tab uses it, and what it does. Another one each time around. */
function powerUpScene(text: TextGrid, c0: number, r0: number, powerUps: readonly PowerUp[], t: number) {
  const d = powerUpDemo(t);
  const { id, at } = SHOWN[d.loop % SHOWN.length];
  const p = powerUps.find((x) => x.id === id);
  const { width: w } = PANEL;
  const cx = c0 + w / 2;
  box(text, c0, r0, w, PANEL.height, 'dim');
  put(text, c0 + 3, r0, ' POWER-UPS ', 'green');
  put(text, cx - 1, r0 + 3, '<@>', 'fg');
  put(text, cx - 3, r0 + 15, '[ YOU ]', 'fg');
  if (d.wordOn) {
    const r = r0 + 5 + d.flight * 6;
    word(text, cx - 2, r, DEMO_GLOWING_WORD, d.typed, 'yellow', 'green');
    const step = Math.floor(t * 8);
    [-4, 4].forEach((dc, i) => put(text, cx + dc - (i === 0 ? 0 : 1), r + ((step + i) % 3) - 1, '*+.'[(step + i) % 3], step % 2 === i ? 'fg' : 'yellow'));
    prompt(text, cx - 6, r0 + 19, DEMO_GLOWING_WORD.slice(0, d.typed), t, 'green');
  }
  if (p) {
    const icon = (row: number, color: PaletteColor, scale: number) => ICONS[id].forEach((line, i) => text.writeScaled(cx - (ICON.cols * scale) / 2, row + i * scale, line, scale, color));
    if (d.held) {
      icon(r0 + 7.5, p.color, 1.6);
      put(text, cx - 5, r0 + 18, 'YOU GOT ONE', 'yellow');
      const key = d.tab ? '>[ TAB ]<' : ' [ TAB ] ';
      text.writeScaled(cx - (key.length * 1.4) / 2, r0 + 19.4, key, 1.4, d.tab || blink(t, 3) ? 'yellow' : 'fg');
    }
    if (d.used >= 0) {
      // It goes to whom it is for, and works there.
      const go = Math.min(1, d.used / 0.18);
      const [from, to] = [r0 + 7.5, at === 'enemy' ? r0 + 1.4 : r0 + 13.4];
      if (go < 1) icon(from + (to - from) * go, p.color, 1.6 - 0.6 * go);
      else {
        const row = at === 'enemy' ? r0 + 3 : r0 + 15;
        const half = at === 'enemy' ? 4 : 6;
        for (const side of [-1, 1]) put(text, cx + side * (half + (Math.floor(t * 6) % 2)) - (side < 0 ? 1 : 0), row, side < 0 ? '((' : '))', p.color);
        if (at === 'enemy' && blink(t, 5)) put(text, cx - 1, row, '<@>', p.color);
      }
      put(text, cx - p.name.length / 2, r0 + 7, p.name, p.color);
      wrapText(p.blurb, 24).forEach((line, i) => put(text, cx - line.length / 2, r0 + 9 + i, line, 'fg'));
    }
  }
  put(text, c0 + 4, r0 + 22, 'TYPE A ', 'fg');
  put(text, c0 + 11, r0 + 22, 'GLOWING WORD', Math.floor(t * 4) % 4 === 3 ? 'fg' : 'yellow');
  put(text, c0 + 24, r0 + 22, 'TO WIN ONE', 'fg');
  put(text, c0 + 4, r0 + 23, 'THEN PRESS', 'fg');
  put(text, c0 + 15, r0 + 23, 'TAB', 'yellow');
  put(text, c0 + 19, r0 + 23, 'TO USE IT', 'fg');
  put(text, c0 + 4, r0 + 24, 'YOU CAN HOLD TWO', 'dim');
}

/** The how-to: DEFEND, ATTACK and POWER-UPS demos side by side, an Enter button and a 30 s auto-start. */
export function howtoScreen(flow: ScreenFlow, powerUps: readonly PowerUp[], play: PlaySound = silent): Screen {
  return {
    draw(text, t, s) {
      if (s.screen !== 'howto') return;
      twoTone(text, 1, 'HOW TO ', 'PLAY', 3.2);
      miniScene(text, PANEL.cols[0], PANEL.row, 'defend', t);
      miniScene(text, PANEL.cols[1], PANEL.row, 'attack', t);
      powerUpScene(text, PANEL.cols[2], PANEL.row, powerUps, t);
      const secs = Math.ceil(s.secondsLeft);
      const w = 60;
      const c0 = (COLS - w) / 2;
      box(text, c0, 34, w, 5, blink(t, 1.5) ? 'yellow' : 'fg');
      const label = '[ENTER]  START NOW';
      text.writeScaled((COLS - [...label].length * 1.5) / 2, 35.1, label, 1.5, 'yellow');
      centered(text, 37.2, `NEXT: ${s.kind === 'private' ? 'YOUR INVITE LINK' : 'FINDING AN OPPONENT'}`, 'dim');
      const msg = `AUTO-START IN ${secs}S`;
      text.writeScaled((COLS - [...msg].length * 1.4) / 2, 39.6, msg, 1.4, secs <= 5 && blink(t, 3) ? 'yellow' : 'fg');
      const n = Math.round((s.secondsLeft / AUTO_SECONDS) * (w - 2));
      put(text, c0, 42, `[${'#'.repeat(n)}${'-'.repeat(w - 2 - n)}]`, secs <= 5 ? 'yellow' : 'dim');
    },
    onKey(e) {
      if (e.key === 'Enter') act(flow, play, 'menuConfirm', () => flow.confirm());
    },
  };
}
