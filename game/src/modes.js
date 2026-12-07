// modes.js — the two modes that are not a full match. Penalty Shootout is a
// five-round duel against the Falcons' keeper: aim with the mouse, hold to
// charge power, release to shoot. Training Ground is keepy-uppy juggling
// plus target practice against the clock. Both reuse the pitch, the ball
// physics and the sound bank, and both keep their own best score.
import { PITCH } from './config.js';
import { clamp, dist } from './physics.js';

// localStorage is a best-effort convenience: some hosts block it, so every
// access is guarded and a failure just means best scores do not persist.
function storeGet(key) {
  try { return Number(window.localStorage.getItem(key) || 0); } catch { return 0; }
}
function storeSet(key, value) {
  try { window.localStorage.setItem(key, String(value)); } catch { /* best scores are optional */ }
}

export class PenaltyShootout {
  constructor(difficulty, sounds) {
    this.difficulty = difficulty;
    this.sounds = sounds;
    this.round = 1;            // 1..5
    this.score = { you: 0, cpu: 0 };
    this.turn = 'you';         // you shoot, then the CPU shoots at you
    this.phase = 'aim';        // aim | power | flying | result
    this.phaseT = 0;
    this.aim = { x: PITCH.W - 60, y: PITCH.H / 2 };
    this.power = 0;
    this.powerDir = 1;
    this.ball = { x: PITCH.W / 2 - 130, y: PITCH.H / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: null };
    this.keeper = { x: PITCH.W - 24, y: PITCH.H / 2, vx: 0, vy: 0, dive: 0, diveDir: 0 };
    this.cpuShooter = { x: PITCH.W / 2 + 130, y: PITCH.H / 2, num: 10, team: 'away', role: 'FW', vx: 0, vy: 0, stamina: 100, sliding: 0, dive: 0 };
    this.message = 'Round 1 — aim with the mouse, hold SPACE to charge, release to shoot';
    this.result = null;        // 'scored' | 'saved' | 'missed'
    this.done = false;
    this.best = storeGet('kk-penalty-best');
  }

  step(dt, mouse) {
    this.phaseT += dt;
    const goalTop = (PITCH.H - PITCH.GOAL_W) / 2;
    const goalBot = (PITCH.H + PITCH.GOAL_W) / 2;

    if (this.phase === 'aim') {
      // The aim marker follows the mouse, clamped inside the goal mouth.
      this.aim.x = clamp(mouse.x, PITCH.W - 90, PITCH.W + 10);
      this.aim.y = clamp(mouse.y, goalTop + 12, goalBot - 12);
    } else if (this.phase === 'power') {
      this.power += this.powerDir * dt * 1.7;
      if (this.power >= 1) { this.power = 1; this.powerDir = -1; }
      if (this.power <= 0) { this.power = 0; this.powerDir = 1; }
    } else if (this.phase === 'flying') {
      this.ball.x += this.ball.vx * dt;
      this.ball.y += this.ball.vy * dt;
      this.ball.z += this.ball.vz * dt;
      if (this.ball.z > 0) this.ball.vz -= 620 * dt;
      else { this.ball.z = 0; this.ball.vz = 0; }
      // Keeper dives toward the shot's arrival height.
      if (this.turn === 'you') {
        const step = 470 * dt;
        this.keeper.y += clamp((this.keeper.diveTargetY ?? this.keeper.y) - this.keeper.y, -step, step);
        this.keeper.y = clamp(this.keeper.y, goalTop - 10, goalBot + 10);
      }
      const atLine = this.turn === 'you' ? this.ball.x >= PITCH.W - 4 : this.ball.x <= 4;
      if (atLine || this.phaseT > 1.6) {
        this.judgeShot(goalTop, goalBot);
      }
    } else if (this.phase === 'result') {
      if (this.phaseT > 1.6) this.nextTurn();
    }
  }

  startPower() {
    if (this.phase !== 'aim') return;
    this.phase = 'power';
    this.power = 0;
    this.powerDir = 1;
  }

  shoot() {
    if (this.phase !== 'power') return;
    const speed = 520 + this.power * 420;
    const tx = this.turn === 'you' ? PITCH.W + 30 : -30;
    const a = Math.atan2(this.aim.y - this.ball.y, tx - this.ball.x);
    this.ball.vx = Math.cos(a) * speed;
    this.ball.vy = Math.sin(a) * speed;
    this.ball.vz = 40 + this.power * 200;
    this.sounds.kick(0.4 + this.power * 0.6);
    // The keeper guesses a side; better keepers guess right more often, and
    // dive to one spot instead of sweeping the whole mouth.
    const guess = Math.random() < this.difficulty.gkSkill;
    const goalTop = (PITCH.H - PITCH.GOAL_W) / 2;
    const goalBot = (PITCH.H + PITCH.GOAL_W) / 2;
    const err = (Math.random() - 0.5) * 120 * (1.25 - this.difficulty.gkSkill);
    this.keeper.diveTargetY = clamp(
      guess ? this.aim.y + err : PITCH.H - this.aim.y, goalTop, goalBot);
    this.keeper.dive = 0.6;
    this.phase = 'flying';
    this.phaseT = 0;
  }

  cpuShoot() {
    // The CPU picks a corner; you are the keeper and the dive is automatic
    // on your timing: the keeper dives toward the ball as it flies.
    this.phase = 'aim';
    this.aim.x = 60;
    this.aim.y = (PITCH.H - PITCH.GOAL_W) / 2 + 20 + Math.random() * (PITCH.GOAL_W - 40);
    this.ball.x = this.cpuShooter.x;
    this.ball.y = this.cpuShooter.y;
    this.ball.vx = 0; this.ball.vy = 0; this.ball.vz = 0;
    // Your keeper defends the left goal this time.
    this.keeper.x = 24;
    this.keeper.y = PITCH.H / 2;
    this.keeper.vy = 0;
    this.phase = 'power';
    this.power = 0.45 + Math.random() * 0.45;
    this.phaseT = 0;
    this.message = `Round ${this.round} — the Falcons shoot! Watch the ball…`;
    // Kick off the flight after a short wind-up.
    this.cpuWindup = 0.7;
  }

  cpuStep(dt) {
    if (this.cpuWindup > 0) {
      this.cpuWindup -= dt;
      if (this.cpuWindup <= 0) {
        const speed = 560 + this.power * 380;
        const a = Math.atan2(this.aim.y - this.ball.y, -30 - this.ball.x);
        this.ball.vx = Math.cos(a) * speed;
        this.ball.vy = Math.sin(a) * speed;
        this.ball.vz = 60 + this.power * 180;
        this.sounds.kick(0.7);
        // Your keeper dives: he reads the shot, better on lower power.
        const goalTop = (PITCH.H - PITCH.GOAL_W) / 2;
        const goalBot = (PITCH.H + PITCH.GOAL_W) / 2;
        const read = Math.random() < (0.85 - this.power * 0.35);
        const err = (Math.random() - 0.5) * 110;
        this.keeper.diveTargetY = clamp(
          read ? this.aim.y + err : PITCH.H - this.aim.y, goalTop, goalBot);
        this.keeper.dive = 0.6;
        this.phase = 'flying';
        this.phaseT = 0;
      }
    }
  }

  judgeShot(goalTop, goalBot) {
    const inMouth = this.ball.y > goalTop && this.ball.y < goalBot && this.ball.z < 46;
    const keeperGotIt = Math.abs(this.keeper.y - this.ball.y) < 34 && this.ball.z < 30;
    let outcome;
    if (!inMouth) outcome = 'missed';
    else if (keeperGotIt) outcome = 'saved';
    else outcome = 'scored';
    this.result = outcome;
    if (outcome === 'scored') {
      if (this.turn === 'you') this.score.you += 1; else this.score.cpu += 1;
      this.sounds.cheer(true);
      this.message = 'GOAL! Bottom corner, no chance for the keeper.';
    } else if (outcome === 'saved') {
      this.sounds.save();
      this.message = 'SAVED! The keeper read it all the way.';
    } else {
      this.sounds.groan();
      this.message = 'Off target — that one sails wide.';
    }
    this.phase = 'result';
    this.phaseT = 0;
  }

  nextTurn() {
    if (this.turn === 'you') {
      this.turn = 'cpu';
      this.cpuShoot();
    } else {
      this.turn = 'you';
      this.round += 1;
      if (this.round > 5) {
        this.done = true;
        if (this.score.you > this.best) {
          this.best = this.score.you;
          storeSet('kk-penalty-best', this.best);
        }
        this.message = this.score.you > this.score.cpu ? 'You win the shootout!'
          : this.score.you < this.score.cpu ? 'The Falcons take the shootout.'
          : 'Dead level — a shootout draw.';
        return;
      }
      this.ball.x = PITCH.W / 2 - 130; this.ball.y = PITCH.H / 2;
      this.ball.vx = 0; this.ball.vy = 0; this.ball.vz = 0; this.ball.z = 0;
      this.keeper.x = PITCH.W - 24; this.keeper.y = PITCH.H / 2; this.keeper.vy = 0;
      this.phase = 'aim';
      this.phaseT = 0;
      this.message = `Round ${this.round} — aim with the mouse, hold SPACE to charge, release to shoot`;
    }
  }

  restart() {
    const fresh = new PenaltyShootout(this.difficulty, this.sounds);
    Object.assign(this, fresh);
  }
}

export class Training {
  constructor(sounds) {
    this.sounds = sounds;
    this.mode = 'juggle';      // juggle | targets
    this.juggles = 0;
    this.bestJuggle = storeGet('kk-juggle-best');
    this.timeLeft = 60;
    this.ball = { x: PITCH.W / 2, y: PITCH.H / 2 + 60, z: 90, vx: 0, vy: 0, vz: 0, owner: null };
    this.targets = [];
    this.targetsHit = 0;
    this.shotsTaken = 0;
    this.spawnTargets();
    this.message = 'Keepy-uppy: click the ball (or press SPACE) to keep it up. 60 seconds!';
    this.done = false;
  }

  spawnTargets() {
    this.targets = [];
    const spots = [
      { x: PITCH.W - 120, y: PITCH.H / 2 - 120 }, { x: PITCH.W - 60, y: PITCH.H / 2 - 60 },
      { x: PITCH.W - 140, y: PITCH.H / 2 + 40 }, { x: PITCH.W - 70, y: PITCH.H / 2 + 120 },
      { x: PITCH.W - 170, y: PITCH.H / 2 },
    ];
    for (const s of spots) this.targets.push({ ...s, r: 26, hit: false, wobble: Math.random() * 6 });
  }

  step(dt) {
    if (this.done) return;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.done = true;
      if (this.juggles > this.bestJuggle) {
        this.bestJuggle = this.juggles;
        storeSet('kk-juggle-best', this.bestJuggle);
      }
      this.message = `Time! ${this.juggles} juggles, ${this.targetsHit}/${this.targets.length} targets hit.`;
      return;
    }
    if (this.mode === 'juggle') {
      const b = this.ball;
      b.vz -= 620 * dt;
      b.z += b.vz * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= Math.pow(0.9, dt * 10);
      b.vy *= Math.pow(0.9, dt * 10);
      b.x = clamp(b.x, 60, PITCH.W - 60);
      b.y = clamp(b.y, 60, PITCH.H - 60);
      if (b.z <= 0) {
        // Dropped: the run restarts, the best is kept.
        this.juggles = 0;
        b.z = 90; b.vz = 0; b.vx = 0; b.vy = 0;
        b.x = PITCH.W / 2; b.y = PITCH.H / 2 + 60;
        this.sounds.groan();
        this.message = 'Dropped! Click the ball to start juggling again.';
      }
    } else {
      // Target practice: the ball sits on the spot, you shoot at the targets.
      const b = this.ball;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.z > 0) b.vz -= 620 * dt; else { b.z = 0; b.vz = 0; }
      b.vx *= Math.pow(0.5, dt);
      b.vy *= Math.pow(0.5, dt);
      for (const t of this.targets) {
        if (!t.hit && dist(b.x, b.y, t.x, t.y) < t.r + 7) {
          t.hit = true;
          this.targetsHit += 1;
          this.sounds.cheer(false);
          this.message = `Target down! ${this.targetsHit}/${this.targets.length} hit.`;
          b.vx = 0; b.vy = 0; b.vz = 0;
          b.x = PITCH.W / 2 - 160; b.y = PITCH.H / 2 + 40; b.z = 0;
          if (this.targetsHit === this.targets.length) {
            this.spawnTargets();
            this.message = 'All targets cleared — a fresh rack appears!';
          }
        }
      }
      if (Math.abs(b.vx) < 5 && Math.abs(b.vy) < 5 && (b.x < PITCH.W / 2 - 200 || b.x > PITCH.W - 40)) {
        b.x = PITCH.W / 2 - 160; b.y = PITCH.H / 2 + 40; b.z = 0; b.vx = 0; b.vy = 0;
      }
    }
  }

  // A click (or SPACE) in juggle mode pops the ball back up.
  juggleKick(mx, my) {
    if (this.mode !== 'juggle' || this.done) return false;
    const b = this.ball;
    if (dist(mx, my, b.x, b.y - b.z * 0.5) < 60) {
      b.vz = 330;
      b.vx = (b.x - mx) * 1.2 + (Math.random() - 0.5) * 60;
      b.vy = (b.y - my) * 1.2 + (Math.random() - 0.5) * 60;
      this.juggles += 1;
      this.sounds.kick(0.3);
      this.message = `${this.juggles} juggle${this.juggles === 1 ? '' : 's'} — keep it up!`;
      return true;
    }
    return false;
  }

  // A click in target mode shoots the ball toward the click.
  shootAt(mx, my) {
    if (this.mode !== 'targets' || this.done) return;
    const b = this.ball;
    const d = dist(b.x, b.y, mx, my);
    if (d < 8) return;
    const a = Math.atan2(my - b.y, mx - b.x);
    b.vx = Math.cos(a) * Math.min(720, 300 + d * 1.1);
    b.vy = Math.sin(a) * Math.min(720, 300 + d * 1.1);
    b.vz = 120;
    this.shotsTaken += 1;
    this.sounds.kick(0.7);
  }

  switchMode(mode) {
    this.mode = mode;
    if (mode === 'targets') {
      this.ball.x = PITCH.W / 2 - 160; this.ball.y = PITCH.H / 2 + 40;
      this.ball.z = 0; this.ball.vx = 0; this.ball.vy = 0; this.ball.vz = 0;
      this.message = 'Target practice: click anywhere to shoot at the glowing targets.';
    } else {
      this.ball.x = PITCH.W / 2; this.ball.y = PITCH.H / 2 + 60; this.ball.z = 90;
      this.ball.vx = 0; this.ball.vy = 0; this.ball.vz = 0;
      this.message = 'Keepy-uppy: click the ball (or press SPACE) to keep it up.';
    }
  }
}
