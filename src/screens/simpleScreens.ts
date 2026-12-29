import type { ScreenFlow } from '../flow/ScreenFlow';
import type { TextGrid } from '../render/AsciiRenderer';
import type { PracticeResult } from '../practice/PracticeSession';
import { blink, centered, formatClock, twoTone } from './draw';
import { GAME_NAME } from './content';
import { runOf, type FlowState } from '../flow/types';
import { computerEndScreen } from './computerEndScreen';
import { onlineEndScreen, type OnlineStats } from './endScreens';
import { practiceEndScreen, type PracticeEndSound } from './practiceEndScreen';
import { act, silent } from './screenSound';
import type { Screen, ScreenSet } from './Screen';

/**
 * Plain, readable versions of every screen so the whole flow can be walked end to end. Screens that have an
 * approved design (menu, how-to, waiting, Countdown) get replaced by the real ones; the end screen hands off to the
 * approved Practice and online designs; Opponent-left and error stay like this until their builds.
 */
const lines = (text: TextGrid, start: number, rows: string[], color: 'fg' | 'dim' = 'fg') => rows.forEach((r, i) => centered(text, start + i, r, color));

export function simpleScreens(flow: ScreenFlow, practiceResult: () => PracticeResult | null = () => null, onlineStats: () => OnlineStats | null = () => null, sound: PracticeEndSound = {}, computerStats: () => OnlineStats | null = () => null, harderComputer: () => void = () => {}): ScreenSet {
  const play = sound.play ?? silent;
  const menu: Screen = {
    draw(text, t, s) {
      if (s.screen !== 'menu') return;
      twoTone(text, 3, GAME_NAME[0], GAME_NAME[1], 3);
      lines(text, 14, ['[1] PRACTICE', '[2] PUBLIC MATCH', '[3] PRIVATE MATCH']);
      centered(text, 22, `[TAB] LANGUAGE: ${s.language === 'en' ? 'ENGLISH' : 'SPANISH'}`, 'dim');
      if (s.serversResting) centered(text, 26, 'SERVERS RESTING: ONLINE MATCHES ARE PAUSED', 'fg');
      void t;
    },
    onKey(e, s) {
      if (s.screen !== 'menu') return;
      if (e.key === '1') flow.choose('practice');
      if (e.key === '2') flow.choose('public');
      if (e.key === '3') flow.choose('private');
      if (e.key === 'Tab') flow.setLanguage(s.language === 'en' ? 'es' : 'en');
    },
  };

  const howto: Screen = {
    draw(text, t, s) {
      if (s.screen !== 'howto') return;
      twoTone(text, 4, 'HOW TO ', 'PLAY', 3);
      lines(text, 14, ['DEFEND: TYPE THE WORD FLYING AT YOU, THEN PRESS ENTER', 'ATTACK: TYPE YOUR RED WORD, THEN PRESS ENTER']);
      centered(text, 22, `AUTO-START IN ${Math.ceil(s.secondsLeft)}S`, 'dim');
      centered(text, 25, blink(t, 1.5) ? '[ENTER] START NOW' : '', 'yellow');
    },
    onKey(e) {
      if (e.key === 'Enter') flow.confirm();
    },
  };

  const waiting: Screen = {
    draw(text, t, s) {
      if (s.screen !== 'waiting') return;
      twoTone(text, 4, s.kind === 'public' ? 'FINDING A ' : 'WAITING FOR ', s.kind === 'public' ? 'RANDOM OPPONENT' : 'YOUR FRIEND', 2.6);
      centered(text, 14, s.phase === 'connecting' ? 'CONNECTING...' : 'SEARCHING...', 'fg');
      if (s.inviteLink) centered(text, 17, s.inviteLink, 'yellow');
      centered(text, 22, `ELAPSED ${formatClock(t)}        [Q] CANCEL`, 'dim');
    },
    onKey(e) {
      if (e.key === 'q' || e.key === 'Q') flow.cancel();
    },
  };

  const countdown: Screen = {
    draw(text, _t, s) {
      if (s.screen !== 'countdown') return;
      const n = Math.max(1, Math.ceil(s.secondsLeft));
      const digit = String(n);
      text.writeScaled((128 - digit.length * 9) / 2, 12, digit, 9, n <= 2 ? 'red' : 'yellow');
      centered(text, 6, 'MATCH STARTS IN', 'fg');
    },
  };

  const match: Screen = { draw() {} }; // the Match is the game scene itself

  const onlineEnd = onlineEndScreen(flow, onlineStats, play);
  const practiceEnd = practiceEndScreen(flow, practiceResult, undefined, sound);
  const computerEnd = computerEndScreen(flow, computerStats, harderComputer, play);
  /** Practice results: a run with power-ups has its own, and never touches the Classic best score. */
  const practiceEndOf = (s: FlowState) => (runOf(s)?.kind === 'powerUps' ? computerEnd : practiceEnd);
  const end: Screen = {
    enter(s) {
      if (s.screen === 'end') practiceEndOf(s).enter(s);
    },
    draw(text, t, s) {
      if (s.screen !== 'end') return;
      if (s.mode === 'practice') practiceEndOf(s).draw(text, t, s);
      else onlineEnd.draw(text, t, s);
    },
    onKey(e, s) {
      if (s.screen !== 'end') return;
      if (s.mode === 'practice') practiceEndOf(s).onKey(e, s);
      else onlineEnd.onKey(e, s);
    },
  };

  const opponentLeft: Screen = {
    draw(text, _t, s) {
      if (s.screen !== 'opponentLeft') return;
      twoTone(text, 6, 'OPPONENT ', 'LEFT', 3);
      if (s.youWin) centered(text, 16, 'YOU WIN', 'green');
      lines(text, 20, [s.kind === 'public' ? '[S] SEARCH FOR A NEW OPPONENT' : '', '[Q] MENU'], 'dim');
    },
    onKey(e) {
      const k = e.key.toLowerCase();
      if (k === 's') flow.searchAgain();
      if (k === 'q') flow.backToMenu();
    },
  };

  const error: Screen = {
    draw(text, _t, s) {
      if (s.screen !== 'error') return;
      const message = { connectFailed: "COULDN'T CONNECT TO THE OTHER PLAYER", inviteFull: 'THIS MATCH IS FULL', inviteExpired: 'THIS INVITE LINK HAS EXPIRED' }[s.reason];
      twoTone(text, 6, 'COULD NOT ', 'JOIN', 3);
      centered(text, 16, message, 'fg');
      lines(text, 20, [s.reason === 'connectFailed' && s.kind === 'public' ? '[S] SEARCH AGAIN' : '', '[Q] MENU'], 'dim');
    },
    onKey(e) {
      const k = e.key.toLowerCase();
      if (k === 's') act(flow, play, 'menuConfirm', () => flow.searchAgain());
      if (k === 'q') act(flow, play, 'menuBack', () => flow.backToMenu());
    },
  };

  return { menu, howto, waiting, countdown, match, end, opponentLeft, error };
}

