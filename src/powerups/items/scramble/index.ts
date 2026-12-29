// SCRAMBLE. A bomb shuffles the letters of every word flying at the opponent.
import type { PowerUp } from '../../types';
import { rules } from './rules';
import { sounds } from './sounds';
import { ScrambleView } from './view';

const scramble: PowerUp = {
  id: 'scramble',
  name: 'SCRAMBLE',
  blurb: 'SHUFFLES THE WORDS ON THEIR SCREEN',
  warning: 'TYPE THE WORDS JUST AS YOU SEE THEM',
  strength: 'light',
  color: 'yellow',
  kind: 'instant',
  ...rules,
  view: () => new ScrambleView(),
  sounds,
};

export default scramble;
