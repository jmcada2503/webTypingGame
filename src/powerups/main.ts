// Dev page: a Match with power-ups against the computer, to try and tune them alone. /sandbox/powerups.html?lang=en|es
import GUI from 'lil-gui';
import '../app/app.css';
import { AppShell } from '../app/AppShell';
import type { GameSession, SessionStatus } from '../app/GameSession';
import { AudioEngine } from '../audio/AudioEngine';
import { heardOnce, MatchSounds } from '../audio/matchSounds';
import { musicInputsOf } from '../audio/music/intensity';
import type { MusicPlayer } from '../audio/music/MusicPlayer';
import { DEFAULT_SOUND_SETTINGS } from '../audio/soundSettings';
import { SOUNDS, type SoundId } from '../audio/sounds';
import { KeyboardTypingInput } from '../input/KeyboardTypingInput';
import type { TypingInput } from '../input/TypingInput';
import type { TextGrid } from '../render/AsciiRenderer';
import { SCREEN_TRANSITION } from '../render/ScreenFilters';
import { AsciiGameView } from '../view/AsciiGameView';
import { NOT_IDLE, type GameViewState, type ViewEvent } from '../view/GameViewState';
import { LANGUAGES, loadWordList, type Language } from '../words/wordLists';
import type { BotSettings } from './Bot';
import { RULES } from './Arena';
import { ICONS } from './icons';
import { PowerUpLayer } from './PowerUpLayer';
import { PowerUpSession } from './PowerUpSession';
import { POWER_UPS } from './registry';
import { POWER_UP_SOUNDS } from './sounds';
import type { PowerUpId } from './types';

const params = new URLSearchParams(location.search);
const language: Language = LANGUAGES.find((l) => l === params.get('lang')) ?? 'en';
/** `?auto`: start at once. `?bot=0`: the computer does nothing. `?mute`. `?only=ink,rocket`: only these can be won. */
const auto = params.has('auto');
const bot: BotSettings = { wpm: Number(params.get('bot') ?? 25), mistakes: 0.06, usesPowerUps: true };
const only = params.get('only')?.split(',') ?? null;
const list = await loadWordList(language);

const sound = new AudioEngine({
  createContext: () => new AudioContext({ latencyHint: 'interactive' }),
  sounds: { ...SOUNDS, ...POWER_UP_SOUNDS },
  settings: { ...DEFAULT_SOUND_SETTINGS, muted: params.has('mute') },
});
sound.listen(window);

const view = await AsciiGameView.create();
const input = new KeyboardTypingInput();
const dev = { immortal: false, glow: 1 };
/** Every sound asked for, newest last (tests read it). */
const played: string[] = [];

/** Start screen -> match -> result, all in one session so the real app shell can run it. */
class Game implements GameSession {
  status: SessionStatus = 'running';
  match: PowerUpSession | null = null;
  private layer: PowerUpLayer | null = null;
  private shown: GameViewState | null = null;
  result: 'won' | 'lost' | null = null;
  /** Esc: time stands still. */
  paused = false;
  private sounds: MatchSounds | null = null;
  private t = 0;
  private over = 0;

  start() {
    window.addEventListener('keydown', (e) => {
      // 3 s: whoever was still typing when it ended must not skip the result with their Enter.
      if (e.key === 'Enter' && (!this.match || (this.result && this.over > 3))) return this.begin();
      if (!this.match) return;
      if (e.key === 'Tab') {
        e.preventDefault();
        if (!e.repeat) this.match.usePowerUp();
      }
      if (e.key === 'Escape') this.match.hold((this.paused = !this.paused));
    });
    if (auto) this.begin();
    else view.setScreen((text, dt) => this.drawStart(text, dt));
  }

  begin() {
    this.dispose();
    this.result = null;
    this.over = 0;
    this.paused = false;
    view.setScreen(null);
    const powerUps = only ? POWER_UPS.map((p) => (only.includes(p.id) ? p : { ...p, canWin: () => false })) : POWER_UPS;
    const play = (id: string) => {
      played.push(id);
      sound.play(id as SoundId);
    };
    const sounds = (this.sounds = new MatchSounds(play));
    this.match = new PowerUpSession({ list, powerUps, bot, onKey: (key) => sounds.key(key) });
    this.layer = new PowerUpLayer({ arena: this.match.arena, source: this.match, powerUps, stage: view, play });
    this.match.arena.immortal = dev.immortal;
    this.match.arena.glowBoost = dev.glow;
    setTimeout(() => {
      input.setEnabled(true);
      this.match?.attachInput(input);
    }, 0); // not the Enter that started it
    this.match.start();
  }

  attachInput(_input: TypingInput) {}

  update(dt: number): ViewEvent[] {
    SCREEN_TRANSITION.level = 0; // no screen changes here, but a power-up's glitch must end (ScreenHost does this in the game)
    const { match } = this;
    if (!match) return [];
    const events = match.update(dt);
    this.sounds?.events(heardOnce(events, match.status !== 'running'));
    if (!this.result && (match.status === 'won' || match.status === 'lost')) {
      this.result = match.status;
      if (this.result === 'won') events.push({ type: 'enemyDestroyed' }); // no ending scene here to blow it up
    }
    this.shown = this.layer!.update(match.state(), this.paused ? 0 : dt, this.result ? 'over' : 'playing');
    if (this.result) {
      this.over += dt;
      if (this.over > 1.2) view.setScreen((text) => this.drawResult(text));
    }
    return events;
  }

  state(): GameViewState {
    return this.shown ?? { lives: 3, typedWord: '', attackWord: '', wordBullets: [], shots: [], enemyDamage: 0, pace: { player: 0, enemy: 0 }, idle: NOT_IDLE };
  }

  dispose() {
    this.layer?.dispose();
    this.match?.dispose();
  }

  private drawStart(text: TextGrid, dt: number) {
    this.t += dt;
    const center = (row: number, s: string, scale: number, color: Parameters<TextGrid['writeScaled']>[4]) => text.writeScaled(64 - (s.length * scale) / 2, row, s, scale, color);
    center(3, 'POWER-UPS', 4, 'yellow');
    center(8, 'DEV PAGE - YOU AGAINST THE COMPUTER', 1, 'dim');
    center(11, 'TYPE A GLOWING WORD TO WIN ONE. PRESS TAB TO USE IT. YOU CAN HOLD TWO.', 1.2, 'fg');
    POWER_UPS.forEach((p, i) => {
      const col = i % 2 === 0 ? 10 : 68;
      const row = Math.round(12.6 + Math.floor(i / 2) * 3.5);
      ICONS[p.id].forEach((line, r) => text.write(col, row + r, line, p.color));
      text.write(col + 10, row, p.name, p.color);
      text.write(col + 10, row + 1, p.blurb, 'fg');
    });
    if (Math.floor(this.t * 2) % 2 === 0) center(38, '[ENTER] START', 2, 'yellow');
    center(41.5, 'ESC PAUSES. THE PANEL ON THE RIGHT CHANGES THE COMPUTER AND GIVES YOU ANY POWER-UP.', 1, 'dim');
  }

  private drawResult(text: TextGrid) {
    const won = this.result === 'won';
    const s = won ? 'YOU WIN' : 'YOU LOSE';
    text.writeScaled(64 - (s.length * 5) / 2, 12, s, 5, won ? 'green' : 'red');
    const m = this.match!.arena;
    [`POWER-UPS: YOU WON ${m.me.stats.won} AND USED ${m.me.timesUsed}. THE COMPUTER WON ${m.foe.stats.won} AND USED ${m.foe.timesUsed}.`, `TIME: ${Math.round(m.time)} S`].forEach((l, i) => text.write(Math.round(64 - l.length / 2), 21 + i * 2, l, 'fg'));
    const again = '[ENTER] PLAY AGAIN';
    if (this.over > 3) text.writeScaled(64 - (again.length * 2) / 2, 30, again, 2, 'yellow');
  }
}

const game = new Game();
const shell = new AppShell(view, game, input);

let music: MusicPlayer | null = null;
let loading = false;
shell.onFrame((_e, dt) => {
  const ctx = sound.context;
  const out = sound.musicInput;
  if (!music && !loading && ctx?.state === 'running' && out && !params.has('mute')) {
    loading = true;
    void import('../audio/music/MusicPlayer').then((m) => (music = m.startMusic(ctx, out)));
  }
  const state = !game.match ? 'menu' : game.result ? (game.result === 'won' ? 'endingWin' : 'endingLose') : game.paused ? 'held' : 'match';
  music?.update(dt, state, (time) => musicInputsOf(game.state(), 'versus', time), game.result === 'won' ? 1 : -1);
});
shell.start();
document.documentElement.classList.add('game-ready');

// ---- the panel ----
const gui = new GUI({ title: 'Power-ups', width: 260 });
gui.add(bot, 'wpm', 0, 90, 1).name('Computer speed (WPM)');
gui.add(bot, 'usesPowerUps').name('Computer uses them');
gui.add(dev, 'glow', 0, 5, 0.25).name('Glowing words x').onChange((v: number) => game.match && (game.match.arena.glowBoost = v));
// 'agreed': the numbers from the design. 'strong': every word glows for the player behind, 3 in 4 are strong ones.
const HELP = { agreed: { glow: RULES.glow.behind, odds: { ...RULES.odds.behind } }, strong: { glow: 1, odds: { light: 5, medium: 20, strong: 75 } } };
gui.add({ help: params.get('help') ?? 'agreed' }, 'help', Object.keys(HELP)).name('Help if behind').onChange((k: keyof typeof HELP) => setHelp(k));
function setHelp(k: keyof typeof HELP) {
  RULES.glow.behind = HELP[k].glow;
  RULES.odds.behind = HELP[k].odds;
}
if (params.get('help') === 'strong') setHelp('strong');
gui.add(RULES.rescue, 'on').name('Rescue when losing');
gui.add(dev, 'immortal').name('Nobody loses Lives').onChange((v: boolean) => game.match && (game.match.arena.immortal = v));
gui.add({ restart: () => game.begin() }, 'restart').name('Restart');
const mine = gui.addFolder('Use one now: me').close();
const theirs = gui.addFolder('Use one now: computer').close();
for (const p of POWER_UPS) {
  mine.add({ go: () => game.match?.arena.use(game.match.arena.me, p.id) }, 'go').name(p.name);
  theirs.add({ go: () => game.match?.arena.use(game.match.arena.foe, p.id) }, 'go').name(p.name);
}
if (auto) gui.hide();

/** For tests: `spike.use('ink', 'foe')`, `spike.send('planet')`, `spike.arena`, `spike.played`. */
Object.assign(window, {
  spike: {
    game,
    view,
    bot,
    played,
    get arena() {
      return game.match!.arena;
    },
    use: (id: PowerUpId, by: 'me' | 'foe' = 'me') => game.match!.arena.use(game.match!.arena[by], id),
    give: (id: PowerUpId, to: 'me' | 'foe' = 'me') => game.match!.arena.win(game.match!.arena[to], id),
    /** A normal word at me (or at the computer). */
    send: (word: string, to: 'me' | 'foe' = 'me', more = {}) => game.match!.arena.sendBullet(game.match!.arena[to], { word, ...more }).id,
  },
});
