// SHELL. My next Shot flies in a shell: the opponent types it once to crack it, once more to destroy it.
import type { PowerUp } from '../../types';
import { shellLook } from './look';
import { absorb, modifyShot } from './rules';
import { sounds } from './sounds';
import { ShellView } from './view';

const shell: PowerUp = {
  id: 'shell',
  name: 'SHELL',
  blurb: 'YOUR NEXT WORD MUST BE TYPED TWICE',
  warning: 'TYPE THE WORD WITH A SHELL TWICE',
  strength: 'medium',
  color: 'green',
  kind: 'load',
  modifyShot,
  absorb,
  // No `botSlowdown`: typing the word twice is what slows the computer down.
  wordLook: shellLook,
  view: () => new ShellView(),
  sounds,
};

export default shell;
