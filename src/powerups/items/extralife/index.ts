// EXTRA LIFE. A tiny repair crew gives one Life back.
import type { PowerUp } from '../../types';
import { rules } from './rules';
import { sounds } from './sounds';
import { ExtraLifeView } from './view';

const extralife: PowerUp = {
  id: 'extralife',
  name: 'EXTRA LIFE',
  blurb: 'GIVES ONE LIFE BACK',
  warning: 'THEY GOT ONE LIFE BACK',
  strength: 'strong',
  color: 'green',
  kind: 'instant',
  ...rules,
  view: () => new ExtraLifeView(),
  sounds,
};

export default extralife;
