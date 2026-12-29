export type Language = 'en' | 'es';
export type MatchKind = 'public' | 'private';
/** A Match against the opponent, or Practice alone. */
export type PlayMode = 'versus' | 'practice';
/** Practice: `classic` = words keep coming, alone. `powerUps` = a full Match with power-ups against the computer. */
export type PracticeKind = 'classic' | 'powerUps';
/** A search or Invite that stays open while the player practises. */
export interface OpenWait {
  kind: MatchKind;
  inviteLink?: string;
}
/** The Practice run on screen, and what the player is waiting for meanwhile (null: nothing). */
export interface PracticeRun {
  kind: PracticeKind;
  wait: OpenWait | null;
}

/** Which screen the player is on, plus what that screen needs to show. */
export type FlowState =
  | { screen: 'menu'; serversResting: boolean; language: Language }
  /** Before every Public / Private match. `secondsLeft` runs to the auto-start. */
  | { screen: 'howto'; kind: MatchKind; secondsLeft: number }
  /** Looking for an opponent (Public) or for a friend (Private, with the Invite link once it exists). */
  | { screen: 'waiting'; kind: MatchKind; phase: 'searching' | 'connecting'; inviteLink?: string }
  /** The big Countdown: input frozen until it ends. */
  | { screen: 'countdown'; mode: PlayMode; secondsLeft: number }
  /** The screen-off / black / screen-on gap: the Match begins only when it ends. */
  | { screen: 'starting'; mode: PlayMode; run?: PracticeRun }
  /** `run`: in Practice only, like on the screens before and after. */
  | { screen: 'match'; mode: PlayMode; link: MatchLink; run?: PracticeRun }
  /** Practice results: a Classic run is over, one with power-ups was won or lost. */
  | { screen: 'end'; mode: 'practice'; result: 'practiceOver' | 'won' | 'lost'; run?: PracticeRun }
  /** After an online Match: how it ended and the state of the Rematch offer. */
  | { screen: 'end'; mode: 'versus'; result: 'won' | 'lost' | 'peace'; kind: MatchKind; rematch: RematchState }
  /** The opponent left during `during`; `youWin` only when it happened in the Match; `keptDropping`: too many signal losses. */
  | { screen: 'opponentLeft'; during: 'waiting' | 'countdown' | 'match'; youWin: boolean; keptDropping: boolean; kind: MatchKind }
  | { screen: 'error'; reason: 'connectFailed' | 'inviteFull' | 'inviteExpired'; kind: MatchKind };

/**
 * The line to the opponent during a Match. Practice is always `ok`.
 * - `away`: their signal is lost (the `losses`-th time in this Match); everything is held; `secondsLeft` of grace.
 * - `back`: they are back; everything stays held for `secondsLeft`, the same moment on both sides.
 */
export type MatchLink =
  | { status: 'ok' }
  | { status: 'away'; secondsLeft: number; losses: number }
  | { status: 'back'; secondsLeft: number };

/**
 * The Rematch offer on an online end screen.
 * - `available`: I can propose. `secondsLeft` is the window (10 s, Public only; `null` = Private, no timer).
 * - `waiting`: I proposed; the opponent has `answerSecondsLeft` to answer. `incoming`: they proposed; I have
 *   `answerSecondsLeft` to accept or deny. The answer time is always the full 10 s, even if the window ran out
 *   meanwhile; `secondsLeft` keeps counting the window in the background (it decides what comes after).
 * - `notice`: a short message (`noAnswer` my request expired, `tooLate` theirs did, `declined` it was denied) for
 *   `noticeSecondsLeft`, after which the options come back (or Rematch is `closed`: after a decline in Public, or
 *   when the window is gone).
 * - `closed`: no Rematch any more. `opponentLeft`: they are gone.
 */
export type RematchState =
  | { status: 'available'; secondsLeft: number | null }
  | { status: 'waiting'; answerSecondsLeft: number; secondsLeft: number | null }
  | { status: 'incoming'; answerSecondsLeft: number; secondsLeft: number | null }
  | { status: 'notice'; notice: 'noAnswer' | 'tooLate' | 'declined'; noticeSecondsLeft: number; secondsLeft: number | null; closes: boolean }
  | { status: 'closed' }
  | { status: 'opponentLeft' };

/** The Practice run of this state, if it is one. */
export const runOf = (s: FlowState): PracticeRun | null => ((s.screen === 'starting' || s.screen === 'match' || s.screen === 'end') && s.mode === 'practice' ? (s.run ?? { kind: 'classic', wait: null }) : null);

/** The search for an opponent that is open: on the waiting screen, or behind Practice. Null once one is found. */
export const searchOf = (s: FlowState): OpenWait | null => (s.screen === 'waiting' ? (s.phase === 'searching' ? { kind: s.kind, inviteLink: s.inviteLink } : null) : (runOf(s)?.wait ?? null));

/** What the player asked for (Enter, Q, menu choices...). The app turns keys into these calls. */
export type MenuChoice = 'practice' | MatchKind;

/** What the matchmaking service and the P2P channel tell the flow. */
export type NetworkEvent =
  | { type: 'inviteCreated'; link: string }
  /** The Invite link can't be used: the match already has two players, or the host is gone. */
  | { type: 'inviteInvalid'; reason: 'full' | 'expired' }
  /** An opponent was found; the two clients now connect to each other. */
  | { type: 'matched' }
  /** Both connections are confirmed (sent at the same moment on both sides: the Countdown starts together). */
  | { type: 'connected' }
  /** The connection can't be made (no network path, the backend refused or is unreachable). */
  | { type: 'connectFailed' }
  /** The opponent's connection dropped; in a Match they get a short grace to come back. */
  | { type: 'opponentDisconnected' }
  /** Their signal is back; the Match resumes `resumeIn` seconds from now (agreed by both sides, so they end together). */
  | { type: 'opponentReconnected'; resumeIn: number }
  /** The opponent is gone for good (closed the tab, left). */
  | { type: 'opponentLeft' }
  /** The opponent's answer to, or offer of, a Rematch. */
  | { type: 'rematch'; message: 'propose' | 'accept' | 'decline' | 'cancel' };

/** The line to matchmaking and to the opponent. The real one is Lambda + WebRTC; tests use fakes. */
export interface FlowNetwork {
  joinQueue(language: Language): void;
  createPrivate(language: Language): void;
  joinPrivate(code: string): void;
  /** Leave the queue or the Private match quietly. */
  leave(): void;
  sendRematch(message: 'propose' | 'accept' | 'decline' | 'cancel'): void;
  onEvent(cb: (event: NetworkEvent) => void): () => void;
}

/** Every length of time in the flow, in seconds. */
export interface FlowConfig {
  howToAutoStartSeconds: number;
  countdownSeconds: number;
  /** The screen-off / black / screen-on gap between the Countdown and the Match. */
  startingSeconds: number;
  connectTimeoutSeconds: number;
  disconnectGraceSeconds: number;
  /** How long after a Public match a Rematch can be proposed (Private: no limit). */
  rematchWindowSeconds: number;
  /** How long the other side has to answer a request, always in full (even after the window). */
  rematchAnswerSeconds: number;
  /** How long NO ANSWER / TOO LATE / DECLINED stay on screen before the options come back. */
  rematchNoticeSeconds: number;
}

export const DEFAULT_FLOW_CONFIG: FlowConfig = {
  howToAutoStartSeconds: 30,
  countdownSeconds: 5,
  startingSeconds: 1.8,
  connectTimeoutSeconds: 10,
  disconnectGraceSeconds: 10,
  rematchWindowSeconds: 10,
  rematchAnswerSeconds: 10,
  rematchNoticeSeconds: 2.4,
};

/** After a signal loss, the Match resumes this long after the signal is back: a beat showing their held words, then the digits. */
export const RESUME_BEAT_SECONDS = 0.8;
export const RESUME_COUNT_SECONDS = 5;
export const RESUME_SECONDS = RESUME_BEAT_SECONDS + RESUME_COUNT_SECONDS;
/** The third signal loss in a Match is too many: the connection can't be played, so there is no grace. */
export const MAX_SIGNAL_LOSSES = 3;
