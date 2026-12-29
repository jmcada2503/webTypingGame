import type { PlaySound } from '../audio/sounds';
import type { ScreenFlow } from '../flow/ScreenFlow';
import type { FlowState } from '../flow/types';
import type { TextGrid } from '../render/AsciiRenderer';
import { drawEnding, type OnlineStats } from './endScreens';
import { COLS, put } from './draw';
import { optionColor, optionLabel, picker, practiceResultMenu, searchNote } from './practiceOptions';
import { act, silent } from './screenSound';

type EndState = Extract<FlowState, { screen: 'end' }>;

const HARDER = 'WANT TO PLAY AGAINST A HARDER BOT?';

/**
 * The result of Practice with power-ups: the look of the online Win / Lose, with the Practice options under it. After a win
 * it asks first whether the next computer should be harder: YES makes it so (`harder`) and plays again at once.
 */
export function computerEndScreen(flow: ScreenFlow, computerStats: () => OnlineStats | null, harder: () => void, play: PlaySound = silent) {
  const menu = practiceResultMenu(flow, play);
  let asking = false;
  const answer = picker(2, play, (i) => {
    asking = false;
    if (i === 1) return play('menuConfirm');
    harder();
    act(flow, play, 'menuConfirm', () => flow.playAgain());
  });
  return {
    enter(s: EndState) {
      menu.reset();
      answer.reset();
      asking = s.result === 'won';
    },

    draw(text: TextGrid, t: number, s: EndState) {
      if (s.mode !== 'practice') return;
      // A run where nobody attacked ends in Peace; its quote needs the options lower.
      const result = s.result === 'practiceOver' ? 'peace' : s.result;
      drawEnding(text, t, { result }, computerStats(), true);
      if (!asking) return menu.draw(text, t, s, result === 'peace' ? 36 : 31);
      text.fill(24, 28, COLS - 48, 6, ' ');
      text.writeScaled((COLS - HARDER.length * 1.6) / 2, 28.5, HARDER, 1.6, 'yellow');
      ['YES', 'NO'].forEach((label, i) => {
        const shown = optionLabel(label, i === answer.sel);
        put(text, COLS / 2 + (i ? 8 : -8) - shown.length / 2, 32, shown, optionColor(i === answer.sel, t));
      });
      searchNote(text, t, s, 35);
    },

    onKey(e: KeyboardEvent, s: EndState) {
      if (s.mode !== 'practice') return;
      if (asking && e.key.toLowerCase() !== 'q') answer.onKey(e);
      else menu.onKey(e, s);
    },
  };
}
