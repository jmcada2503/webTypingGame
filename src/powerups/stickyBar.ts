import { matchPrefix } from '../utils/matchPrefix';
import type { Bullet } from './types';

/**
 * Which flying word has the bar under it (the next one to type). Power-ups make words overtake each other, so the bar
 * is sticky: it goes to the nearest word and stays there until that word is gone. While its own word is being typed it
 * shows the one after, and comes back if the player gives up. A word that takes more than one Life (Giant word) only
 * gets it when nothing else is flying.
 */
export class StickyBar {
  /** The word it belongs to, and the one it is under right now. */
  private home: string | null = null;
  private shown: string | null = null;

  next(bullets: readonly Bullet[], typed: string): string | null {
    const normal = bullets.filter((b) => b.lives < 2);
    const near = (normal.length > 0 ? normal : [...bullets]).sort((a, b) => b.flight - a.flight);
    const length = [...typed].length;
    const target = length > 0 ? near.find((b) => matchPrefix(typed, b.word) === length)?.id : undefined;
    const flying = (id: string | null) => near.some((b) => b.id === id);
    const nearest = () => near.find((b) => b.id !== target)?.id ?? null;

    if (!flying(this.home)) this.home = flying(this.shown) ? this.shown : (near[0]?.id ?? null);
    if (this.home !== target) this.shown = this.home;
    else if (!flying(this.shown) || this.shown === target) this.shown = nearest();
    return this.shown;
  }
}
