// GIANT WORD. One huge, slow word leaves at once; if it lands it takes 2 Lives.
import type { PowerUp } from '../../types';
import { giantLook } from './look';
import { giantFliesAt, sendGiant, updateLanes } from './rules';
import { sounds } from './sounds';
import { GiantView } from './view';

const giant: PowerUp = {
  id: 'giant',
  name: 'GIANT WORD',
  blurb: 'A HUGE SLOW WORD THAT TAKES 2 LIVES',
  warning: 'TYPE IT OR LOSE 2 LIVES',
  strength: 'strong',
  color: 'red',
  kind: 'instant',
  use: sendGiant,
  update: updateLanes,
  botWants: (_bot, foe) => !giantFliesAt(foe),
  wordLook: giantLook,
  view: () => new GiantView(),
  sounds,
};

export default giant;
