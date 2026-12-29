import type { TextGrid } from '../render/AsciiRenderer';
import type { FrontText } from '../render/FrontText';
import { SCREEN_FLIP } from '../render/ScreenFilters';
import type { ViewParts } from '../view/AsciiGameView';
import type { GameViewState, WordLook } from '../view/GameViewState';
import type { PowerUpDraw } from '../view/GameView';
import type { Arena } from './Arena';
import { glowLook } from './glowLook';
import { Hud } from './Hud';
import { StickyBar } from './stickyBar';
import type { MatchPhase } from '../screens/ScreenHost';
import type { ArenaEvent, Bullet, PowerUp, PowerUpId, PowerUpView, ViewFrame } from './types';

/** Where the layer hears the Match: a `MatchSession`, or the dev page's session against the computer. */
export interface PowerUpSource {
  /** This frame's events, in order, each once. */
  takeArenaEvents(): ArenaEvent[];
  /** The sounds asked for since the last call. */
  takeSounds(): string[];
}

/** What the layer needs from the view: the scene's pieces, text over everything, and its place in the frame. */
export interface PowerUpStage {
  readonly parts: ViewParts;
  readonly front: FrontText;
  setPowerUpLayer(draw: PowerUpDraw | null): void;
}

export interface PowerUpLayerOptions {
  arena: Arena;
  source: PowerUpSource;
  powerUps: readonly PowerUp[];
  stage: PowerUpStage;
  play: (id: string) => void;
}

/**
 * Everything power-ups add to one player's screen and sound during one Match: the held ones and the banners (`Hud`),
 * each power-up's own view, the looks of the flying words, the bar under the next word and the loaded Attack word.
 * It only reads the Arena, never changes the Match. `update` runs after the session's, `draw` after the scene.
 */
export class PowerUpLayer {
  private readonly hud = new Hud();
  private readonly views = new Map<PowerUpId, PowerUpView>();
  /** Time of the animations: it stands still while the Match is held. */
  private t = 0;
  private readonly bar = new StickyBar();
  private ended = false;
  private frame: ViewFrame | null = null;

  constructor(private readonly o: PowerUpLayerOptions) {
    for (const p of o.powerUps) if (p.view) this.views.set(p.id, p.view());
    o.stage.setPowerUpLayer((text, hidden) => this.draw(text, hidden));
  }

  /**
   * One frame: hear what happened, play its sounds, and return `state` dressed for the view (a copy). Call it before
   * the frame's ViewEvents reach the view: a power-up may replace the normal effect of a word.
   * `dt` 0: time stands still.
   */
  update(state: GameViewState, dt: number, phase: MatchPhase): GameViewState {
    const { arena, source, play } = this.o;
    this.t += dt;
    this.ended = phase === 'over';
    const v = (this.frame = this.newFrame(this.dress(state), dt, phase === 'held'));
    const sounds = new Set(source.takeSounds());
    for (const e of source.takeArenaEvents()) {
      this.hud.on(e, v);
      this.each((view) => view.on?.(e, v));
      const cue = cueOf(e, arena);
      if (cue) sounds.add(cue);
    }
    // Peace, or an opponent who left: no 'over' event tells the views to clear the screen, so their effects go now.
    if (this.ended && !arena.winner) this.clearViews();
    this.each((view) => view.before?.(v));
    // Again: the views asked for sounds of their own. Each sound once per frame: three words landing together must
    // not be three times as loud.
    for (const id of source.takeSounds()) sounds.add(id);
    sounds.forEach(play);
    return v.state;
  }

  /** Give the screen back as it was. */
  dispose() {
    const { stage } = this.o;
    stage.setPowerUpLayer(null);
    this.clearViews();
    this.frame = null;
    stage.parts.hitFx.resetCamera();
    stage.front.clear();
  }

  // ---- internals ----

  /**
   * Run something on every view. One that throws is dropped for the rest of the Match: a broken effect must never stop the
   * frame loop, which would freeze the game for good.
   */
  private each(run: (view: PowerUpView, id: PowerUpId) => unknown) {
    for (const [id, view] of [...this.views]) {
      try {
        run(view, id);
      } catch (error) {
        console.error(`The ${id} effect broke and is off for this Match`, error);
        this.views.delete(id);
        try {
          view.dispose?.();
        } catch {
          // It is gone either way.
        }
      }
    }
  }

  private clearViews() {
    this.each((view) => view.dispose?.());
    this.views.clear();
    SCREEN_FLIP.angle = 0;
  }

  private draw(text: TextGrid, hidden: boolean) {
    const v = this.frame;
    if (!v) return;
    v.text = text;
    if (!hidden) this.each((view) => view.draw?.(v));
    // A hacked Attack word can't be read: no "type it" and no decoration over the one that says so.
    const readable = !this.o.powerUps.some((p) => p.hidesAttackWord?.(v.me));
    this.hud.draw(v, { banners: !hidden, held: !this.ended, loaded: !this.ended && readable });
    if (readable && v.state.loaded) this.each((view, id) => id === v.me.loaded && view.drawLoaded?.(v));
  }

  private newFrame(state: GameViewState, dt: number, held: boolean): ViewFrame {
    const { arena, stage } = this.o;
    const { parts, front } = stage;
    // `text` comes with `draw`: nothing may be written before the scene is drawn.
    return { dt, t: this.t, arena, held, me: arena.me, foe: arena.foe, state, text: null as unknown as TextGrid, front, parts, attackRect: parts.cockpit.attackRect };
  }

  /** The snapshot with what power-ups change in it. A copy: the views may change it further, never the Match. */
  private dress(state: GameViewState): GameViewState {
    const { me } = this.o.arena;
    const flying = new Map(me.bullets.map((b) => [b.id, b]));
    // Once the Match is over there is nothing left to fire: the Attack word goes back to its place.
    const loaded = me.loaded && !this.ended ? this.o.arena.powerUp(me.loaded) : null;
    return {
      ...state,
      wordBullets: state.wordBullets.map((w) => {
        const b = flying.get(w.id);
        return b ? { ...w, look: this.look(b) } : { ...w };
      }),
      shots: state.shots.map((s) => ({ ...s })),
      nextId: this.bar.next(me.bullets, me.typed),
      loaded: loaded && { scale: 1.9 + 0.18 * Math.sin(this.t * 8), color: loaded.color, rows: 0 },
    };
  }

  private look(b: Bullet): Partial<WordLook> {
    const { arena, powerUps } = this.o;
    const look: Partial<WordLook> = b.glow ? glowLook(this.t) : {};
    for (const p of powerUps) Object.assign(look, p.wordLook?.(b, arena.me, arena, this.t));
    return look;
  }
}

/** The shared sound of an event, if it has one: only what happens to me, and the words that fly at me. */
function cueOf(e: ArenaEvent, arena: Arena): string | null {
  if (e.type === 'fired') return e.side === arena.foe && e.bullet.glow ? 'core.glow' : null;
  if (!('side' in e) || e.side !== arena.me) return null;
  if (e.type === 'won') return 'core.won';
  if (e.type === 'dropped') return 'core.dropped';
  if (e.type === 'used' && arena.powerUp(e.id).kind === 'load') return 'core.loaded';
  return null;
}
