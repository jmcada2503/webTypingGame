// HACK. For some seconds the opponent can't see their Attack word.
import type { PowerUp } from '../../types';
import { rules } from './rules';
import { sounds } from './sounds';
import { HackView } from './view';

const hack: PowerUp = {
  id: 'hack',
  name: 'HACK',
  blurb: 'HIDES THEIR ATTACK WORD',
  warning: "YOU CAN'T SEE YOUR ATTACK WORD",
  strength: 'medium',
  color: 'green',
  kind: 'instant',
  ...rules,
  view: () => new HackView(),
  sounds,
};

export default hack;
