// RETURN. The nearest word flying at me turns around and flies at the one who sent it.
import type { PowerUp } from '../../types';
import { rules } from './rules';
import { sounds } from './sounds';
import { ReturnView } from './view';

const back: PowerUp = {
  id: 'return',
  name: 'RETURN',
  blurb: 'THE NEAREST WORD GOES BACK TO THEM',
  warning: 'YOUR OWN WORD IS COMING BACK',
  strength: 'medium',
  color: 'yellow',
  kind: 'instant',
  ...rules,
  wordLook: (b) => (b.power === 'return' ? { color: 'red' } : null),
  view: () => new ReturnView(),
  sounds,
};

export default back;
