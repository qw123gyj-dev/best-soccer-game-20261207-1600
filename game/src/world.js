// world.js — the match itself: two teams of five, the ball, the clock, the
// score, the stats, and every restart (kickoff, goal kick, corner, throw-in).
// It owns no drawing and no input; the loop in main.js calls step() and the
// renderer reads the plain state it leaves behind.
import { FORMATIONS, MATCH, PITCH, TEAMS } from './config.js';
import { clamp, dist, dribbleBall, stepBall, stepPlayer } from './physics.js';

export function makePlayer(team, slot, attackDir) {
  return {
    team, role: slot.role, num: slot.num, name: slot.name,
    x: slot.x * PITCH.W, y: slot.y * PITCH.H,
    homeX: slot.x * PITCH.W, homeY: slot.y * PITCH.H,
    vx: 0, vy: 0, stamina: 100, sprinting: false,
    speedMul: slot.role === 'FW' ? 1.06 : slot.role === 'GK' ? 0.94 : 1,
    tackleCd: 0, sliding: 0, dive: 0, diveX: 0, diveY: 0,
    attackDir, // +1 attacks right, -1 attacks left
  };
}

export class Match {
  constructor(difficultyKey, difficulty) {
    this.difficultyKey = difficultyKey;
    this.difficulty = difficulty;
    this.players = [];
    for (const slot of FORMATIONS.home) this.players.push(makePlayer('home', slot, 1));
    for (const slot of FORMATIONS.away) this.players.push(makePlayer('away', slot, -1));
    this.ball = { x: PITCH.W / 2, y: PITCH.H / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: 'home', passTarget: null, shotPower: 0 };
    this.score = { home: 0, away: 0 };
    this.half = 1;
    this.clock = 0;             // seconds elapsed in the current half
    this.phase = 'kickoff';     // kickoff | play | goal | halftime | fulltime
    this.phaseT = 0;            // seconds spent in this phase
    this.kickoffTeam = 'home';
    this.controlled = this.players[4]; // the human drives the home striker first
    this.stats = {
      home: { shots: 0, passes: 0, tackles: 0, possession: 0 },
      away: { shots: 0, passes: 0, tackles: 0, possession: 0 },
    };
    this.events = [];           // recent feed lines for the HUD ticker
    this.lastGoal = null;       // {team, scorer, minute} for the banner
    this.restart = null;        // pending restart description
    this.winner = null;
    this.crowdExcite = 0;      // 0..1, decays; drives the crowd animation
    this.shotFlash = 0;
  }

  teamPlayers(team) { return this.players.filter((p) => p.team === team); }
  keeper(team) { return this.teamPlayers(team).find((p) => p.role === 'GK'); }
  scorerName(team) {
    const fw = this.teamPlayers(team).find((p) => p.role === 'FW');
    return fw ? fw.name : team;
  }

  log(text) {
    this.events.unshift(text);
    if (this.events.length > 5) this.events.pop();
  }

  setPhase(phase) { this.phase = phase; this.phaseT = 0; }

  resetKickoff(team) {
    this.kickoffTeam = team;
    for (const p of this.players) {
      p.x = p.homeX; p.y = p.homeY; p.vx = 0; p.vy = 0;
      p.stamina = Math.min(100, p.stamina + 25);
      p.sliding = 0; p.dive = 0;
    }
    // The kickoff taker stands on the ball at the centre spot.
    const taker = this.teamPlayers(team).find((p) => p.role === 'FW');
    taker.x = PITCH.W / 2 - taker.attackDir * 26;
    taker.y = PITCH.H / 2;
    this.ball.x = PITCH.W / 2; this.ball.y = PITCH.H / 2;
    this.ball.z = 0; this.ball.vx = 0; this.ball.vy = 0; this.ball.vz = 0;
    this.ball.owner = taker;
    this.ball.lastTouch = team;
    this.controlled = team === 'home' ? taker : this.players[4];
    this.setPhase('kickoff');
  }

  // ---- restarts -----------------------------------------------------------
  outOfBounds() {
    const b = this.ball;
    if (b.x < 0 || b.x > PITCH.W) return 'goal-line';
    if (b.y < 0 || b.y > PITCH.H) return 'touchline';
    return null;
  }

  doRestart(kind) {
    const b = this.ball;
    const last = b.lastTouch;
    if (kind === 'touchline') {
      // Throw-in to the team that did NOT touch it last, from the touchline.
      const team = last === 'home' ? 'away' : 'home';
      const taker = this.nearestOutfielder(team, b.x, clamp(b.y, 40, PITCH.H - 40));
      taker.x = clamp(b.x, 60, PITCH.W - 60);
      taker.y = b.y < 0 ? 18 : PITCH.H - 18;
      b.x = taker.x; b.y = taker.y; b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0;
      b.owner = taker; b.lastTouch = team;
      this.log(`${TEAMS[team].short} throw-in`);
      this.setPhase('kickoff');
      this.phaseT = -0.4; // a beat shorter than a kickoff
    } else {
      // Goal-line: a goal kick if the attackers touched it last, else a corner.
      const goalX = b.x < 0 ? 0 : PITCH.W;
      const concededBy = goalX === 0 ? 'home' : 'away';
      const attacking = goalX === 0 ? 'away' : 'home'; // who attacks this goal
      if (last === attacking) {
        // Attackers touched it last: goal kick for the defending team.
        const team = concededBy;
        const gk = this.keeper(team);
        b.x = team === 'home' ? 90 : PITCH.W - 90;
        b.y = PITCH.H / 2;
        b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0;
        b.owner = gk; b.lastTouch = team;
        gk.x = b.x; gk.y = b.y;
        this.log(`${TEAMS[team].short} goal kick`);
      } else {
        // Defenders touched it last: corner for the attacking team.
        const team = attacking;
        const taker = this.nearestOutfielder(team, goalX, b.y < PITCH.H / 2 ? 0 : PITCH.H);
        taker.x = goalX === 0 ? 26 : PITCH.W - 26;
        taker.y = b.y < PITCH.H / 2 ? 26 : PITCH.H - 26;
        b.x = taker.x; b.y = taker.y; b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0;
        b.owner = taker; b.lastTouch = team;
        this.log(`${TEAMS[team].short} corner`);
      }
      this.setPhase('kickoff');
      this.phaseT = -0.4;
    }
    this.controlled = this.ball.owner && this.ball.owner.team === 'home'
      ? this.ball.owner : this.players[4];
  }

  nearestOutfielder(team, x, y) {
    let best = null, bd = 1e9;
    for (const p of this.teamPlayers(team)) {
      if (p.role === 'GK') continue;
      const d = dist(p.x, p.y, x, y);
      if (d < bd) { bd = d; best = p; }
    }
    return best || this.teamPlayers(team)[0];
  }

  // ---- goals ---------------------------------------------------------------
  checkGoal() {
    const b = this.ball;
    if (b.z >= PITCH.CROSSBAR_Z) return false;
    const inMouth = b.y > (PITCH.H - PITCH.GOAL_W) / 2 && b.y < (PITCH.H + PITCH.GOAL_W) / 2;
    if (!inMouth) return false;
    if (b.x <= 0) return this.goal('away');
    if (b.x >= PITCH.W) return this.goal('home');
    return false;
  }

  goal(team) {
    this.score[team] += 1;
    this.lastGoal = { team, scorer: this.scorerName(team), minute: this.minuteLabel() };
    this.crowdExcite = 1;
    this.log(`GOAL! ${TEAMS[team].name} ${this.score.home}-${this.score.away}`);
    this.setPhase('goal');
    return true;
  }

  minuteLabel() {
    const total = (this.half - 1) * MATCH.HALF_SECONDS + this.clock;
    const m = Math.floor(total / 6); // a 4-minute match reads as a 90-minute one
    return `${String(m).padStart(2, '0')}'`;
  }

  clockLabel() {
    const t = Math.max(0, MATCH.HALF_SECONDS - this.clock);
    const m = Math.floor(t / 60), s = Math.floor(t % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  endMatch() {
    this.winner = this.score.home > this.score.away ? 'home'
      : this.score.away > this.score.home ? 'away' : 'draw';
    this.setPhase('fulltime');
  }

  // ---- per-frame step ------------------------------------------------------
  step(dt, ai) {
    this.phaseT += dt;
    this.crowdExcite = Math.max(0, this.crowdExcite - dt * 0.25);
    this.shotFlash = Math.max(0, this.shotFlash - dt * 2);

    if (this.phase === 'fulltime' || this.phase === 'halftime') {
      stepBall(this.ball, dt);
      return;
    }
    if (this.phase === 'goal') {
      stepBall(this.ball, dt);
      if (this.phaseT > 2.6) {
        if (this.score.home >= MATCH.FIRST_TO || this.score.away >= MATCH.FIRST_TO) {
          this.endMatch();
        } else {
          this.resetKickoff(this.score.home > this.score.away ? 'away' : 'home');
        }
      }
      return;
    }
    if (this.phase === 'kickoff' && this.phaseT < 0.55) return; // whistle beat

    this.phase = 'play';
    this.clock += dt;

    // Possession clock.
    if (this.ball.owner) this.stats[this.ball.owner.team].possession += dt;

    // Half-time / full-time.
    if (this.clock >= MATCH.HALF_SECONDS) {
      if (this.half === 1) {
        this.half = 2; this.clock = 0;
        this.setPhase('halftime');
        this.resetKickoff(this.kickoffTeam === 'home' ? 'away' : 'home');
        this.setPhase('halftime');
        this.phaseT = 0;
      } else {
        this.endMatch();
      }
      return;
    }

    // AI moves everyone except the human-controlled player.
    ai.update(this, dt);

    // Players move; the ball carrier dribbles. The controlled player's
    // target velocity is set by main.js each frame before step() runs.
    for (const p of this.players) {
      const wantSprint = p === this.controlled ? p.wantSprint : p.wantSprint;
      stepPlayer(p, p.tx || 0, p.ty || 0, dt, !!wantSprint && p.stamina > 0);
      if (p.sliding > 0) p.sliding -= dt;
      if (p.tackleCd > 0) p.tackleCd -= dt;
      if (p.dive > 0) {
        p.dive -= dt;
        // Dive toward the chosen spot at full stretch, stopping on it.
        const step = 470 * dt;
        p.y += clamp((p.diveTargetY ?? p.y) - p.y, -step, step);
        p.x = clamp(p.x, -PITCH.GOAL_D, PITCH.W + PITCH.GOAL_D);
        p.y = clamp(p.y, 10, PITCH.H - 10);
      }
    }

    stepBall(this.ball, dt, (kind) => {
      if (kind === 'post') this.shotFlash = 1;
    });
    if (this.ball.owner) dribbleBall(this.ball, this.ball.owner);

    // A loose ball can be picked up by the nearest player.
    if (!this.ball.owner && this.ball.z < 22) this.tryPickup();

    // A diving keeper smothers a shot he gets a hand to.
    if (!this.ball.owner && this.ball.z < 34) {
      for (const p of this.players) {
        if (p.role === 'GK' && p.dive > 0 && dist(p.x, p.y, this.ball.x, this.ball.y) < 28) {
          this.ball.owner = p;
          this.ball.vx = 0; this.ball.vy = 0; this.ball.vz = 0; this.ball.z = 0;
          this.ball.passTarget = null;
          this.log(`${TEAMS[p.team].short} keeper saves it!`);
          break;
        }
      }
    }

    // Pass interception: a pass in flight is cut off by an opponent it runs into.
    if (this.ball.passTarget && !this.ball.owner) {
      this.ball.passAge = (this.ball.passAge || 0) + dt;
      for (const p of this.players) {
        if (p.team === this.ball.lastTouch) continue;
        if (dist(p.x, p.y, this.ball.x, this.ball.y) < 20 && this.ball.passAge > 0.08) {
          this.ball.owner = p;
          this.ball.passTarget = null;
          this.log(`${TEAMS[p.team].short} intercepts`);
          break;
        }
      }
    }

    if (this.checkGoal()) return;

    const out = this.outOfBounds();
    if (out) this.doRestart(out);
  }

  tryPickup() {
    const b = this.ball;
    let best = null, bd = 26;
    for (const p of this.players) {
      if (p.dive > 0) continue;
      const d = dist(p.x, p.y, b.x, b.y);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) {
      // The pass target claims it first when the pass arrives.
      if (b.passTarget && best !== b.passTarget && dist(b.passTarget.x, b.passTarget.y, b.x, b.y) < 34) best = b.passTarget;
      b.owner = best;
      b.passTarget = null;
      b.vx = 0; b.vy = 0; b.vz = 0;
      if (best.team === 'home') this.controlled = best;
    }
  }

  // The human's tackle: a sliding lunge that knocks a loose ball free.
  slideTackle(p) {
    if (p.tackleCd > 0 || p.sliding > 0) return false;
    p.tackleCd = MATCH.TACKLE_COOLDOWN;
    p.sliding = 0.45;
    const sp = Math.hypot(p.vx, p.vy);
    const a = sp > 20 ? Math.atan2(p.vy, p.vx) : Math.atan2(this.ball.y - p.y, this.ball.x - p.x);
    p.vx = Math.cos(a) * 460;
    p.vy = Math.sin(a) * 460;
    const carrier = this.ball.owner;
    if (carrier && carrier.team !== p.team && dist(p.x, p.y, carrier.x, carrier.y) < MATCH.TACKLE_RANGE + 14) {
      this.ball.owner = null;
      this.ball.vx = Math.cos(a) * 320;
      this.ball.vy = Math.sin(a) * 320;
      this.ball.lastTouch = p.team;
      this.stats[p.team].tackles += 1;
      this.log(`${TEAMS[p.team].short} slide tackle!`);
      return true;
    }
    return false;
  }
}
