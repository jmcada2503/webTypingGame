// SCREEN FLIP. The opponent's whole view turns upside down for 5 s; only the Typed word stays upright.
import type { PowerUp } from '../../types';
import { rules } from './rules';
import { sounds } from './sounds';
import { FlipView } from './view';

const flip: PowerUp = {
  id: 'flip',
  name: 'SCREEN FLIP',
  blurb: 'TURNS THEIR VIEW UPSIDE DOWN',
  warning: 'YOUR VIEW IS UPSIDE DOWN',
  strength: 'light',
  color: 'green',
  kind: 'instant',
  ...rules,
  view: () => new FlipView(),
  sounds,
};

export default flip;
