// TRIPLE SHOT. My Attack word, typed once, flies at the opponent three times at once.
import type { PowerUp } from '../../types';
import { tripleLook } from './look';
import { botSlowdown, modifyShot } from './rules';
import { sounds } from './sounds';
import { TripleView } from './view';

const triple: PowerUp = {
  id: 'triple',
  name: 'TRIPLE SHOT',
  blurb: 'YOUR NEXT WORD FLIES THREE TIMES',
  warning: 'THREE WORDS ARE COMING AT ONCE',
  strength: 'strong',
  color: 'red',
  kind: 'load',
  modifyShot,
  glowFavors: 'return', // with two more of them still coming
  botSlowdown,
  wordLook: tripleLook,
  view: () => new TripleView(),
  sounds,
};

export default triple;
