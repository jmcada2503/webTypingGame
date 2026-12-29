// INK. Like the squid's: a blob of characters bursts over the opponent's view and drips away.
import type { PowerUp } from '../../types';
import { rules } from './rules';
import { sounds } from './sounds';
import { InkView } from './view';

const ink: PowerUp = {
  id: 'ink',
  name: 'INK',
  blurb: 'COVERS THEIR SCREEN',
  warning: 'YOUR SCREEN IS COVERED',
  strength: 'medium',
  color: 'fg',
  kind: 'instant',
  ...rules,
  view: () => new InkView(),
  sounds,
};

export default ink;
