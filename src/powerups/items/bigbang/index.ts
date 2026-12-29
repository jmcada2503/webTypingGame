// BIG BANG. A shockwave leaves my ship: three words fly back at the opponent, the rest are destroyed.
import type { PowerUp } from '../../types';
import { doomedLook } from './look';
import { rules } from './rules';
import { sounds } from './sounds';
import { BigBangView } from './view';

const bigbang: PowerUp = {
  id: 'bigbang',
  name: 'BIG BANG',
  blurb: 'SENDS 3 WORDS BACK, DESTROYS THE REST',
  warning: 'YOUR WORDS ARE COMING BACK',
  strength: 'strong',
  color: 'yellow',
  kind: 'instant',
  ...rules,
  wordLook: doomedLook,
  view: () => new BigBangView(),
  sounds,
};

export default bigbang;
