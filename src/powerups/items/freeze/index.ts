// FREEZE. Every word flying at me turns to ice and stops for 5 s.
import type { PowerUp } from '../../types';
import { rules } from './rules';
import { sounds } from './sounds';
import { FreezeView } from './view';

const freeze: PowerUp = {
  id: 'freeze',
  name: 'FREEZE',
  blurb: 'INCOMING WORDS STOP FOR 5 S',
  warning: 'YOUR WORDS STOPPED IN THE AIR',
  strength: 'strong',
  color: 'fg',
  kind: 'instant',
  ...rules,
  view: () => new FreezeView(),
  sounds,
};

export default freeze;
