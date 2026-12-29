// All the power-ups. Each lives in its own folder under items/.
import bigbang from './items/bigbang';
import extralife from './items/extralife';
import flip from './items/flip';
import freeze from './items/freeze';
import giant from './items/giant';
import hack from './items/hack';
import ink from './items/ink';
import back from './items/return';
import rocket from './items/rocket';
import scramble from './items/scramble';
import shell from './items/shell';
import shield from './items/shield';
import triple from './items/triple';
import type { PowerUp } from './types';

export const POWER_UPS: readonly PowerUp[] = [rocket, scramble, flip, ink, hack, shell, shield, back, freeze, triple, giant, bigbang, extralife];
