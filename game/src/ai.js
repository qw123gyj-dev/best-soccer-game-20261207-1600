// ai.js — the brains of the nine players the human does not drive. Each one
// re-thinks on its own timer (slower on Amateur, instant on World Class):
// press the carrier, make runs off the ball, dribble, pass to the open man,
// shoot in range, and keepers who read a shot and dive for it.
import { MATCH, PITCH } from './config.js';
import { clamp, dist, passBall, shootBall } from './physics.js';

export class TeamAI {
  constructor() {
    this.brain = new Map(); // player -> {thinkT, tx, ty, holdT}
  }

  brainOf(p) {
    if (!this.brain.has(p)) this.brain.set(p, { thinkT: Math.random() * 0.3, tx: 0, ty: 0, holdT: 0 });
    return this.brain.get(p);
  }

  update(match, dt) {
    const diff = match.difficulty;
    for (const p of match.players) {
      if (p === match.controlled) continue;
      const b = this.brainOf(p);
      b.thinkT -= dt;
      if (b.thinkT <= 0) {
        b.thinkT = 0.12 + (1 - diff.aiReact) * 0.35 + Math.random() * 0.08;
        this.think(match, p, b);
      }
      // Move toward the brain's target velocity.
      const sprint = b.sprint && p.stamina > 12;
      p.sprinting = sprint;
      this.applyMove(match, p, b, dt, sprint);
    }
  }

  applyMove(match, p, b, dt, sprint) {
    // stepPlayer lives in world.js's step; here we only store intent.
    p.tx = b.tx;
    p.ty = b.ty;
    p.wantSprint = sprint;
  }

  think(match, p, b) {
    const ball = match.ball;
    const diff = match.difficulty;
    const myGoalX = p.team === 'home' ? 0 : PITCH.W;
    const oppGoalX = p.team === 'home' ? PITCH.W : 0;
    const attackDir = p.attackDir;

    if (p.role === 'GK') return this.thinkKeeper(match, p, b, myGoalX);

    const hasBall = ball.owner && ball.owner.team === p.team;
    const iHaveIt = ball.owner === p;
    const loose = !ball.owner;

    if (iHaveIt) {
      // Dribble upfield, pass when pressed, shoot when in range.
      const goalDist = dist(p.x, p.y, oppGoalX, PITCH.H / 2);
      const presser = this.nearestOpponent(match, p, 45);
      const shootRange = 340 * (0.85 + diff.aiShot * 0.4);
      if (goalDist < shootRange && Math.abs(p.y - PITCH.H / 2) < 220 && Math.random() < diff.aiShot) {
        // Aim for a corner: the keeper can only cover part of the mouth.
        const side = Math.random() < 0.5 ? -1 : 1;
        const aimY = PITCH.H / 2 + side * (55 + Math.random() * 75);
        shootBall(ball, p, oppGoalX, aimY, 0.55 + Math.random() * 0.4);
        match.stats[p.team].shots += 1;
        b.tx = 0; b.ty = 0;
        return;
      }
      // Only give it up under real pressure; otherwise drive at the goal.
      if (presser || Math.random() < 0.08) {
        const mate = this.bestPassTarget(match, p);
        if (mate && (presser || Math.random() < 0.5)) {
          passBall(ball, p, mate);
          match.stats[p.team].passes += 1;
          b.tx = 0; b.ty = 0;
          return;
        }
      }
      // Dribble toward goal, steering around the nearest defender.
      const dodge = this.nearestOpponent(match, p, 90);
      let ty = (PITCH.H / 2 - p.y) * 0.6;
      if (dodge) ty += (p.y < dodge.y ? -1 : 1) * 140;
      b.tx = attackDir * MATCH.WALK_SPEED * (0.85 + diff.aiSpeed * 0.15);
      b.ty = clamp(ty, -MATCH.WALK_SPEED, MATCH.WALK_SPEED);
      b.sprint = goalDist < 320;
      return;
    }

    if (loose) {
      // Nearest outfielder chases the loose ball; the rest hold shape.
      const mates = match.teamPlayers(p.team).filter((q) => q.role !== 'GK' && q !== match.controlled);
      const nearest = mates.reduce((a, q) => (dist(q.x, q.y, ball.x, ball.y) < dist(a.x, a.y, ball.x, ball.y) ? q : a), mates[0]);
      if (nearest === p) {
        const a = Math.atan2(ball.y - p.y, ball.x - p.x);
        const sp = MATCH.WALK_SPEED * (0.9 + diff.aiSpeed * 0.12);
        b.tx = Math.cos(a) * sp; b.ty = Math.sin(a) * sp;
        b.sprint = dist(p.x, p.y, ball.x, ball.y) > 120;
      } else {
        this.holdShape(match, p, b, 0.6);
      }
      return;
    }

    if (hasBall) {
      // Off the ball: make a run ahead of the carrier, staying onside of shape.
      const carrier = ball.owner;
      const aheadX = carrier.x + attackDir * 190;
      const laneY = clamp(p.homeY + (carrier.y - PITCH.H / 2) * 0.35, 60, PITCH.H - 60);
      const a = Math.atan2(laneY - p.y, aheadX - p.x);
      const d = dist(p.x, p.y, aheadX, laneY);
      const sp = d > 40 ? MATCH.WALK_SPEED * 0.85 : 0;
      b.tx = Math.cos(a) * sp; b.ty = Math.sin(a) * sp;
      b.sprint = d > 220;
      return;
    }

    // Defending: the two nearest press, everyone else drops into shape.
    const carrier = ball.owner;
    const mates = match.teamPlayers(p.team).filter((q) => q.role !== 'GK');
    const sorted = [...mates].sort((a, c) => dist(a.x, a.y, carrier.x, carrier.y) - dist(c.x, c.y, carrier.x, carrier.y));
    const pressers = sorted.slice(0, diff.aiReact > 0.9 ? 2 : 1);
    if (pressers.includes(p)) {
      const a = Math.atan2(carrier.y - p.y, carrier.x - p.x);
      const sp = MATCH.WALK_SPEED * (0.92 + diff.aiSpeed * 0.14);
      b.tx = Math.cos(a) * sp; b.ty = Math.sin(a) * sp;
      b.sprint = dist(p.x, p.y, carrier.x, carrier.y) > 90;
      // Slide in when right on top of the carrier.
      if (dist(p.x, p.y, carrier.x, carrier.y) < 34 && p.tackleCd <= 0 && Math.random() < 0.5) {
        match.slideTackle(p);
      }
    } else {
      this.holdShape(match, p, b, 1);
    }
  }

  holdShape(match, p, b, urgency) {
    // Drift back toward the home spot, shifted by where the ball is.
    const ball = match.ball;
    const shiftX = (ball.x - PITCH.W / 2) * 0.28 * p.attackDir * -1;
    const tx = clamp(p.homeX - shiftX * 0 + (ball.x - PITCH.W / 2) * 0.22, 40, PITCH.W - 40);
    const ty = clamp(p.homeY + (ball.y - PITCH.H / 2) * 0.25, 50, PITCH.H - 50);
    const a = Math.atan2(ty - p.y, tx - p.x);
    const d = dist(p.x, p.y, tx, ty);
    const sp = d > 26 ? MATCH.WALK_SPEED * 0.7 * urgency : 0;
    b.tx = Math.cos(a) * sp; b.ty = Math.sin(a) * sp;
    b.sprint = false;
  }

  thinkKeeper(match, p, b, myGoalX) {
    const ball = match.ball;
    const diff = match.difficulty;
    // While diving, the keeper commits to the dive: no steering mid-air.
    if (p.dive > 0) { b.tx = 0; b.ty = 0; return; }
    // Stand on the line between the ball and the centre of the goal.
    const goalCx = myGoalX;
    const goalCy = PITCH.H / 2;
    const standX = goalCx + (p.team === 'home' ? 26 : -26);
    const standY = clamp(goalCy + (ball.y - goalCy) * 0.30, goalCy - 90, goalCy + 90);
    // Read a shot: if the ball is flying at my goal, dive across it.
    const flyingAtMe = ball.owner === null && Math.abs(ball.vx) > 260 &&
      ((p.team === 'home' && ball.vx < 0) || (p.team === 'away' && ball.vx > 0));
    if (flyingAtMe && p.dive <= 0 && Math.random() < diff.gkSkill) {
      const timeToLine = Math.abs((goalCx - ball.x) / ball.vx);
      const arriveY = ball.y + ball.vy * timeToLine;
      if (Math.abs(arriveY - goalCy) < PITCH.GOAL_W / 2 + 30 && ball.z < PITCH.CROSSBAR_Z + 20
        && Math.abs(arriveY - p.y) < 150) {
        p.dive = 0.55;
        p.diveX = 0;
        // The keeper reads the shot but not perfectly: better keepers guess
        // closer to where the ball will actually arrive. He dives TO that
        // spot and stops there instead of sweeping across the whole mouth.
        const err = (Math.random() - 0.5) * 170 * (1.25 - diff.gkSkill);
        p.diveTargetY = clamp(arriveY + err, goalCy - PITCH.GOAL_W / 2, goalCy + PITCH.GOAL_W / 2);
        b.tx = 0; b.ty = 0;
        return;
      }
    }
    const a = Math.atan2(standY - p.y, standX - p.x);
    const d = dist(p.x, p.y, standX, standY);
    const sp = d > 12 ? MATCH.WALK_SPEED * 0.8 : 0;
    b.tx = Math.cos(a) * sp; b.ty = Math.sin(a) * sp;
    b.sprint = false;
  }

  nearestOpponent(match, p, range) {
    let best = null, bd = range;
    for (const q of match.players) {
      if (q.team === p.team) continue;
      const d = dist(p.x, p.y, q.x, q.y);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  bestPassTarget(match, p) {
    let best = null, bestScore = -1e9;
    for (const q of match.teamPlayers(p.team)) {
      if (q === p || q.role === 'GK') continue;
      const forward = (q.x - p.x) * p.attackDir;
      const openness = 200 - Math.min(200, this.nearestOpponent(match, q, 999)
        ? dist(q.x, q.y, this.nearestOpponent(match, q, 999).x, this.nearestOpponent(match, q, 999).y) : 200);
      const score = forward * 0.9 + openness + Math.random() * 40;
      if (score > bestScore) { bestScore = score; best = q; }
    }
    return best;
  }
}
