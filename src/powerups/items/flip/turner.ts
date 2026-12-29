/** Stiffness (rad/s) and damping of the turn: over in 0.25 s, then it wobbles past and settles by about 0.6 s. */
const SPEED = 13;
const DAMPING = 0.5;
const KICK = 9;
const STEP = 1 / 240;

/** An angle on a spring: 0 = the right way up, PI = upside down. It always turns the same way round, and rests exactly. */
export class Turner {
  angle = 0;
  private speed = 0;
  /** Half turns to be at: even = the right way up. */
  private half = 0;

  update(over: boolean, dt: number) {
    if (dt <= 0) return;
    if ((this.half % 2 === 1) !== over) this.half++;
    const target = this.half * Math.PI;
    for (let left = dt; left > 0; left -= STEP) {
      const h = Math.min(STEP, left);
      this.speed += (SPEED * SPEED * (target - this.angle) - 2 * DAMPING * SPEED * this.speed) * h;
      this.angle += this.speed * h;
    }
    if (Math.abs(target - this.angle) > 0.003 || Math.abs(this.speed) > 0.05) return;
    this.speed = 0;
    this.half %= 2;
    this.angle = this.half * Math.PI;
  }

  /** Knock it: it wobbles where it is. */
  kick() {
    this.speed += KICK;
  }
}
