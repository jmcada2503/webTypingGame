// SHIELD. A bubble around my ship breaks the next word that reaches me.
import type { PowerUp } from '../../types';
import { block, canWin, raise } from './rules';
import { sounds } from './sounds';
import { ShieldView } from './view';

const shield: PowerUp = {
  id: 'shield',
  name: 'SHIELD',
  blurb: 'STOPS THE NEXT WORD THAT HITS YOU',
  warning: 'THEIR SHIELD WILL STOP ONE WORD',
  strength: 'medium',
  color: 'fg',
  kind: 'instant',
  canWin,
  use: raise,
  block,
  view: () => new ShieldView(),
  sounds,
};

export default shield;
