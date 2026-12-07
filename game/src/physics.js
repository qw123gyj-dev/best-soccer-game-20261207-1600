// physics.js — the ball and the players, as pure step functions over plain
// data. The ball has a height (z) so a charged shot genuinely rises over a
// defender and drops back down; players are circles with acceleration and
// friction, so movement feels weighty instead of teleporting.
import { MATCH, PITCH } from './config.js';

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
export function angleTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }

// One physics step for the ball: ground friction, vertical gravity, goal
// posts, and the touchlines (the world decides the restart, this only keeps
// the ball inside the arena until then).
export function stepBall(ball, dt, onPost) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  if (ball.z > 0) {
    ball.vz -= MATCH.GRAVITY_Z * dt;
  } else {
    ball.z = 0;
    if (ball.vz < -140) { ball.vz = -ball.vz * 0.42; if (onPost) onPost('bounce'); }
    else ball.vz = 0;
  }
  const fr = Math.pow(MATCH.BALL_FRICTION, dt);
  ball.vx *= fr;
  ball.vy *= fr;
  if (Math.abs(ball.vx) < 4) ball.vx = 0;
  if (Math.abs(ball.vy) < 4) ball.vy = 0;

  // Goal posts: the ball pings off them when it is below the crossbar.
  const posts = [
    { x: 0, y: (PITCH.H - PITCH.GOAL_W) / 2 },
    { x: 0, y: (PITCH.H + PITCH.GOAL_W) / 2 },
    { x: PITCH.W, y: (PITCH.H - PITCH.GOAL_W) / 2 },
    { x: PITCH.W, y: (PITCH.H + PITCH.GOAL_W) / 2 },
  ];
  for (const p of posts) {
    const d = dist(ball.x, ball.y, p.x, p.y);
    const min = MATCH.BALL_RADIUS + PITCH.POST_R;
    if (d < min && d > 0.01 && ball.z < PITCH.CROSSBAR_Z) {
      const nx = (ball.x - p.x) / d, ny = (ball.y - p.y) / d;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx -= 2 * dot * nx;
        ball.vy -= 2 * dot * ny;
        ball.vx *= 0.82; ball.vy *= 0.82;
        ball.x = p.x + nx * min;
        ball.y = p.y + ny * min;
        if (onPost) onPost('post');
      }
    }
  }
  // Side netting behind the goals stops a ball that went in.
  if (ball.x < -PITCH.GOAL_D) { ball.x = -PITCH.GOAL_D; ball.vx = Math.abs(ball.vx) * 0.3; }
  if (ball.x > PITCH.W + PITCH.GOAL_D) { ball.x = PITCH.W + PITCH.GOAL_D; ball.vx = -Math.abs(ball.vx) * 0.3; }
}

// Accelerate a player toward a target velocity, with a top speed and a
// stamina cost when sprinting. Returns the speed actually reached.
export function stepPlayer(p, tx, ty, dt, sprinting) {
  const top = (sprinting ? MATCH.SPRINT_SPEED : MATCH.WALK_SPEED) * (p.speedMul || 1);
  const accel = 1500;
  p.vx += clamp(tx - p.vx, -accel * dt, accel * dt);
  p.vy += clamp(ty - p.vy, -accel * dt, accel * dt);
  const sp = Math.hypot(p.vx, p.vy);
  if (sp > top) { p.vx *= top / sp; p.vy *= top / sp; }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  // Keep players on the pitch (keepers may step a little into the goal).
  const m = p.role === 'GK' ? PITCH.GOAL_D : 6;
  p.x = clamp(p.x, -m, PITCH.W + m);
  p.y = clamp(p.y, MATCH.PLAYER_RADIUS, PITCH.H - MATCH.PLAYER_RADIUS);
  if (sprinting && sp > 60) {
    p.stamina = Math.max(0, p.stamina - MATCH.SPRINT_DRAIN * dt);
  } else {
    p.stamina = Math.min(100, p.stamina + MATCH.STAMINA_REGEN * dt);
  }
  if (p.stamina <= 0) p.sprinting = false;
  return Math.hypot(p.vx, p.vy);
}

// A short pass along the ground to a teammate.
export function passBall(ball, from, to, lead = 0.35) {
  const tx = to.x + to.vx * lead, ty = to.y + to.vy * lead;
  const d = dist(from.x, from.y, tx, ty);
  const a = angleTo(from.x, from.y, tx, ty);
  const speed = Math.max(300, Math.min(MATCH.PASS_SPEED, d * 2.4));
  ball.vx = Math.cos(a) * speed;
  ball.vy = Math.sin(a) * speed;
  ball.vz = 0;
  ball.owner = null;
  ball.lastTouch = from.team;
  ball.passTarget = to;
  ball.passAge = 0;
}

// A charged shot: power 0..1 sets speed and height, so a full charge rises.
export function shootBall(ball, from, tx, ty, power) {
  const a = angleTo(from.x, from.y, tx, ty);
  const speed = 380 + power * (MATCH.SHOT_MAX_SPEED - 380);
  ball.vx = Math.cos(a) * speed;
  ball.vy = Math.sin(a) * speed;
  ball.vz = 40 + power * 160;
  ball.owner = null;
  ball.lastTouch = from.team;
  ball.passTarget = null;
  ball.shotPower = power;
}

// The ball sticks to its owner while dribbled.
export function dribbleBall(ball, owner) {
  if (!owner) return;
  const a = Math.atan2(owner.vy, owner.vx);
  const sp = Math.hypot(owner.vx, owner.vy);
  const ahead = sp > 30 ? 16 : 12;
  ball.x = owner.x + Math.cos(a) * ahead;
  ball.y = owner.y + Math.sin(a) * ahead;
  ball.z = 0;
  ball.vx = owner.vx;
  ball.vy = owner.vy;
}
