// ROCKET. My next Shot flies in 2/3 of the normal time, shaking and trailing fire.
import type { PowerUp } from '../../types';
import { rocketLook } from './look';
import { modifyShot } from './rules';
import { sounds } from './sounds';
import { RocketView } from './view';

const rocket: PowerUp = {
  id: 'rocket',
  name: 'ROCKET',
  blurb: 'YOUR NEXT SHOT FLIES FASTER',
  warning: 'THEIR NEXT WORD FLIES FASTER',
  strength: 'light',
  color: 'red',
  kind: 'load',
  modifyShot,
  // No `botSlowdown`: the computer already has less time to type the word, as a player does.
  wordLook: rocketLook,
  view: () => new RocketView(),
  sounds,
};

export default rocket;
