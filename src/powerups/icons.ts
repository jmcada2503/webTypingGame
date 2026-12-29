// One ASCII icon per power-up, 7 x 3 cells. In the slots there are only icons, never words, so
// they can't be taken for words to type.
import type { PowerUpId } from './types';

export const ICON = { cols: 7, rows: 3 };

export const ICONS: Record<PowerUpId, readonly [string, string, string]> = {
  rocket: ['   ^   ', '  /#\\  ', '  *** '.padEnd(7)],
  scramble: ['   _,* ', '  (??) ', "  '--' "],
  flip: [' ^   | ', ' |   | ', ' |   v '],
  ink: [' .%#:. ', '%#####:', " ':%#' "],
  hack: [' .---. ', ' |x x| ', " '###' "],
  shell: ['  ___  ', ' /#_#\\ ', ' \\_#_/ '],
  shield: [' ._+_. ', ' |   | ', '  \\_/  '],
  freeze: [' \\ | / ', ' --*-- ', ' / | \\ '],
  triple: [' ^ ^ ^ ', ' # # # ', " ' ' ' "],
  giant: ['   /// ', ' (@@@  ', " '@@'  "],
  bigbang: [' .-"-. ', '(( @ ))', " '-.-' "],
  // It comes down and goes back up.
  return: [' |   ^ ', ' |   | ', " '---' "],
  extralife: [' .-.-. ', ' \\ + / ', '  \\_/  '],
};
