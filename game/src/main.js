// main.js — the game loop and the screen state machine. It wires input,
// world, AI, modes, sound and rendering together, and it owns the human
// player's actions: move, pass, charged shot, sprint, slide tackle and
// switching. A `?shot=` URL parameter stages a fixed scene for screenshots
// (title, match, penalty, goal, fulltime) without changing how the game plays.
import { DIFFICULTY, MATCH, PITCH } from './config.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { Match } from './world.js';
import { TeamAI } from './ai.js';
import { PenaltyShootout, Training } from './modes.js';
import { Renderer } from './render.js';
import { clamp, dist, passBall, shootBall } from './physics.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const input = new Input(canvas);
const sounds = new SoundBank();
const renderer = new Renderer(canvas);
const ai = new TeamAI();

input.onFirstGesture = () => sounds.ensure();

const game = {
  screen: 'title',        // title | modes | difficulty | match | penalty | training
  modeKey: 'quick',
  diffKey: 'pro',
  modeSel: 0,
  diffSel: 1,
  match: null,
  penalty: null,
  training: null,
  paused: false,
  charge: 0,              // shot charge 0..1 while SPACE is held
  charging: false,
  chargeT: 0,
  time: 0,
  shot: null,             // ?shot= staging parameter
};

function announce(text) { statusEl.textContent = text; }

function startMatch() {
  game.match = new Match(game.diffKey, DIFFICULTY[game.diffKey]);
  game.match.resetKickoff('home');
  game.match.log(`${game.match.difficulty.label} · Comets kick off`);
  game.screen = 'match';
  game.paused = false;
  game.charge = 0;
  game.charging = false;
  sounds.ensure();
  sounds.whistle(1);
  announce('Quick match started. Crimson Comets versus Azure Falcons.');
}

function startPenalty() {
  game.penalty = new PenaltyShootout(DIFFICULTY[game.diffKey], sounds);
  game.screen = 'penalty';
  sounds.ensure();
}

function startTraining() {
  game.training = new Training(sounds);
  game.screen = 'training';
  sounds.ensure();
}

// ---- the human player's actions in a match ---------------------------------
function bestPassTarget(match, from) {
  let best = null, bestScore = -1e9;
  for (const q of match.teamPlayers('home')) {
    if (q === from || q.role === 'GK') continue;
    const forward = (q.x - from.x) * from.attackDir;
    let nearestOpp = 1e9;
    for (const o of match.teamPlayers('away')) nearestOpp = Math.min(nearestOpp, dist(q.x, q.y, o.x, o.y));
    const score = forward * 1.1 + Math.min(200, nearestOpp) + Math.random() * 20;
    if (score > bestScore) { bestScore = score; best = q; }
  }
  return best;
}

function humanPass(match) {
  const p = match.controlled;
  if (match.ball.owner !== p || match.phase !== 'play') return;
  const mate = bestPassTarget(match, p);
  if (!mate) return;
  passBall(match.ball, p, mate);
  match.stats.home.passes += 1;
  sounds.pass();
}

function humanShoot(match, power) {
  const p = match.controlled;
  if (match.ball.owner !== p || match.phase !== 'play') return;
  const goalX = PITCH.W;
  const side = Math.random() < 0.5 ? -1 : 1;
  const aimY = PITCH.H / 2 + side * (55 + Math.random() * 75);
  shootBall(match.ball, p, goalX, aimY, power);
  match.stats.home.shots += 1;
  match.shotFlash = 1;
  sounds.kick(0.4 + power * 0.6);
}

function switchPlayer(match) {
  const mates = match.teamPlayers('home').filter((p) => p.role !== 'GK');
  // Pick the outfielder nearest the ball who is not the current one.
  const sorted = [...mates].sort((a, b) => dist(a.x, a.y, match.ball.x, match.ball.y) - dist(b.x, b.y, match.ball.x, match.ball.y));
  const next = sorted.find((p) => p !== match.controlled) || sorted[0];
  match.controlled = next;
  sounds.click();
}

function handleMatchInput(match, dt) {
  const p = match.controlled;
  // Movement.
  const mv = input.moveVector();
  const sprint = input.down('ShiftLeft', 'ShiftRight') && p.stamina > 0;
  p.wantSprint = sprint;
  p.tx = mv.x * (sprint ? MATCH.SPRINT_SPEED : MATCH.WALK_SPEED);
  p.ty = mv.y * (sprint ? MATCH.SPRINT_SPEED : MATCH.WALK_SPEED);

  // Pass: left mouse click toward the best teammate.
  for (const c of input.takeClicks()) {
    if (c.button === 2) { match.slideTackle(p); sounds.click(); continue; }
    humanPass(match);
  }

  // Charged shot: hold SPACE, release to shoot.
  if (input.down('Space')) {
    if (match.ball.owner === p && match.phase === 'play') {
      if (!game.charging) { game.charging = true; game.chargeT = 0; }
      game.chargeT += dt;
      game.charge = clamp(game.chargeT / 0.9, 0, 1);
    }
  } else if (game.charging) {
    humanShoot(match, Math.max(0.15, game.charge));
    game.charging = false;
    game.charge = 0;
    game.chargeT = 0;
  }

  if (input.pressed('KeyC')) { match.slideTackle(p); sounds.click(); }
  if (input.pressed('KeyQ') || input.pressed('Tab')) switchPlayer(match);
  if (input.pressed('KeyR')) startMatch();
  if (input.pressed('KeyM')) { sounds.muted = !sounds.muted; }
}

// Pause is toggled in the frame loop, not here, so it still works while paused.
export function togglePause() {
  game.paused = !game.paused;
  sounds.click();
}

// ---- menu navigation ---------------------------------------------------------
function menuKeys(sel, count) {
  if (input.pressed('ArrowUp') || input.pressed('KeyW')) return (sel + count - 1) % count;
  if (input.pressed('ArrowDown') || input.pressed('KeyS')) return (sel + 1) % count;
  return sel;
}

// ---- the frame ---------------------------------------------------------------
let last = performance.now();

function frame(now) {
  try {
    frameBody(now);
  } catch (err) {
    // One bad frame must never kill the game: report it and keep going.
    const el = document.getElementById('errlog');
    if (el) el.textContent += `ERROR: ${err.message}\n`;
  }
  requestAnimationFrame(frame);
}

function frameBody(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.time += dt;
  renderer.resize();
  const ctx = renderer.ctx;
  const v = renderer.view();

  if (game.screen === 'title') {
    renderer.drawArena(ctx, v, game.time, 0);
    renderer.drawTitle(ctx, game.time);
    if (input.pressed('Enter') || input.takeClicks().length > 0) {
      game.screen = 'modes';
      sounds.ensure(); sounds.click();
    }
  } else if (game.screen === 'modes') {
    renderer.drawArena(ctx, v, game.time, 0);
    game.modeSel = menuKeys(game.modeSel, 3);
    renderer.drawModeSelect(ctx, game.modeSel);
    if (input.pressed('Enter')) {
      sounds.click();
      game.modeKey = ['quick', 'penalty', 'training'][game.modeSel];
      game.screen = 'difficulty';
    } else if (input.pressed('Escape')) game.screen = 'title';
    // Click a row directly.
    for (const c of input.takeClicks()) {
      const idx = Math.floor((c.y - canvas.height * 0.34 + 46) / 92);
      if (idx >= 0 && idx < 3) {
        game.modeSel = idx;
        game.modeKey = ['quick', 'penalty', 'training'][idx];
        game.screen = 'difficulty';
        sounds.click();
      }
    }
  } else if (game.screen === 'difficulty') {
    renderer.drawArena(ctx, v, game.time, 0);
    game.diffSel = menuKeys(game.diffSel, 3);
    renderer.drawDifficultySelect(ctx, game.diffSel);
    if (input.pressed('Enter')) {
      sounds.click();
      game.diffKey = ['amateur', 'pro', 'world'][game.diffSel];
      if (game.modeKey === 'quick') startMatch();
      else if (game.modeKey === 'penalty') startPenalty();
      else startTraining();
    } else if (input.pressed('Escape')) game.screen = 'modes';
    for (const c of input.takeClicks()) {
      const idx = Math.floor((c.y - canvas.height * 0.34 + 46) / 92);
      if (idx >= 0 && idx < 3) {
        game.diffSel = idx;
        game.diffKey = ['amateur', 'pro', 'world'][idx];
        if (game.modeKey === 'quick') startMatch();
        else if (game.modeKey === 'penalty') startPenalty();
        else startTraining();
        sounds.click();
      }
    }
  } else if (game.screen === 'match') {
    const match = game.match;
    if (input.pressed('KeyP') || input.pressed('Escape')) togglePause();
    if (!game.paused) {
      handleMatchInput(match, dt);
      const prevScore = match.score.home + match.score.away;
      const prevPhase = match.phase;
      match.step(dt, ai);
      if (match.score.home + match.score.away > prevScore) {
        sounds.cheer(true);
        renderer.burst(renderer.canvas.width / 2, renderer.canvas.height * 0.3);
      }
      if (prevPhase !== 'goal' && match.phase === 'goal') announce(`Goal! ${match.score.home} ${match.score.away}`);
      if (match.phase === 'fulltime') sounds.whistle(3);
      if (match.phase === 'halftime' && match.phaseT < dt + 0.01) sounds.whistle(1);
    }
    renderer.drawArena(ctx, v, game.time, match.crowdExcite);
    for (const p of match.players) renderer.drawPlayer(ctx, v, p, match.controlled, game.time);
    renderer.drawBall(ctx, v, match.ball, game.time);
    renderer.drawParticles(ctx, dt);
    renderer.drawScoreboard(ctx, v, match);
    renderer.drawSidePanels(ctx, v, match, `QUICK MATCH · ${match.difficulty.label.toUpperCase()}`);
    renderer.drawGoalBanner(ctx, match, game.time);
    renderer.drawShootCharge(ctx, v, game.charge);
    if (game.paused) {
      renderer.drawPause(ctx);
      if (input.pressed('KeyR')) startMatch();
      if (input.pressed('KeyQ')) game.screen = 'title';
    }
    if (match.phase === 'fulltime') {
      renderer.drawFulltime(ctx, match);
      if (input.pressed('Enter')) startMatch();
      if (input.pressed('Escape')) game.screen = 'title';
    } else if (match.phase === 'halftime' && match.phaseT > 2.2) {
      // Halftime lasts a few seconds, then the second half kicks off.
      match.resetKickoff('away');
      match.setPhase('play');
      match.clock = 0;
    }
    if (match.phase === 'halftime') renderer.drawHalftime(ctx, match);
  } else if (game.screen === 'penalty') {
    const pen = game.penalty;
    // toWorld returns arena coordinates; the pitch starts MARGIN inside it.
    const w = renderer.toWorld(v, input.mouse.x, input.mouse.y);
    w.x -= PITCH.MARGIN; w.y -= PITCH.MARGIN;
    if (!pen.done) {
      if (pen.turn === 'you') {
        if (input.down('Space') && pen.phase === 'aim') pen.startPower();
        if (!input.down('Space') && pen.phase === 'power') pen.shoot();
        pen.step(dt, w);
      } else {
        pen.cpuStep(dt);
        pen.step(dt, w);
      }
      for (const c of input.takeClicks()) {
        if (pen.phase === 'aim' && pen.turn === 'you') pen.startPower();
      }
    }
    renderer.drawArena(ctx, v, game.time, 0);
    // The shooter and the keeper on the pitch.
    const shooter = pen.turn === 'you'
      ? { x: pen.ball.x - 40, y: pen.ball.y, num: 9, team: 'home', role: 'FW', vx: 0, vy: 0, stamina: 100, sliding: 0, dive: 0 }
      : pen.cpuShooter;
    renderer.drawPlayer(ctx, v, { ...shooter, team: pen.turn === 'you' ? 'home' : 'away' }, null, game.time);
    renderer.drawPlayer(ctx, v, { x: pen.keeper.x, y: pen.keeper.y, num: 1, team: 'away', role: 'GK', vx: 0, vy: pen.keeper.vy, stamina: 100, sliding: 0, dive: pen.keeper.dive }, null, game.time);
    renderer.drawBall(ctx, v, pen.ball, game.time);
    renderer.drawPenalty(ctx, v, pen, input.mouse);
    if (pen.done) {
      if (input.pressed('Enter')) startPenalty();
      if (input.pressed('Escape')) game.screen = 'title';
    } else if (input.pressed('Escape')) game.screen = 'title';
  } else if (game.screen === 'training') {
    const tr = game.training;
    const w = renderer.toWorld(v, input.mouse.x, input.mouse.y);
    w.x -= PITCH.MARGIN; w.y -= PITCH.MARGIN;
    if (!tr.done) {
      tr.step(dt);
      for (const c of input.takeClicks()) {
        const cw = renderer.toWorld(v, c.x, c.y);
        cw.x -= PITCH.MARGIN; cw.y -= PITCH.MARGIN;
        if (tr.mode === 'juggle') tr.juggleKick(cw.x, cw.y);
        else tr.shootAt(cw.x, cw.y);
      }
      if (input.pressed('Space') && tr.mode === 'juggle') tr.juggleKick(tr.ball.x, tr.ball.y - 20);
      if (input.pressed('Digit1')) tr.switchMode('juggle');
      if (input.pressed('Digit2')) tr.switchMode('targets');
    }
    renderer.drawArena(ctx, v, game.time, 0);
    if (tr.mode === 'targets') {
      for (const t of tr.targets) {
        if (t.hit) continue;
        const p = renderer.toScreen(v, PITCH.MARGIN + t.x, PITCH.MARGIN + t.y);
        ctx.fillStyle = '#ef476f';
        ctx.beginPath(); ctx.arc(p.x, p.y, t.r * v.scale, 0, 6.29); ctx.fill();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 3 * v.scale;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${Math.max(12, 20 * v.scale)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('◎', p.x, p.y);
      }
    }
    renderer.drawBall(ctx, v, tr.ball, game.time);
    renderer.drawTraining(ctx, v, tr);
    if (tr.done) {
      if (input.pressed('Enter')) startTraining();
      if (input.pressed('Escape')) game.screen = 'title';
    } else if (input.pressed('Escape')) game.screen = 'title';
  }

  input.endFrame();
}

// ---- screenshot staging ------------------------------------------------------
// ?shot=match stages a live match (score 2-1, second half, ball mid-pass);
// ?shot=goal stages the celebration banner; ?shot=fulltime the final whistle;
// ?shot=penalty stages the shootout; anything else is the title screen.
function stageShot() {
  const q = new URLSearchParams(location.search);
  const shot = q.get('shot');
  if (!shot) return;
  game.diffKey = 'pro';
  if (shot === 'match' || shot === 'goal' || shot === 'fulltime') {
    game.match = new Match('pro', DIFFICULTY.pro);
    game.match.resetKickoff('home');
    const m = game.match;
    m.score.home = 2; m.score.away = 1;
    m.half = 2; m.clock = 61;
    m.stats.home.shots = 7; m.stats.away.shots = 5;
    m.stats.home.passes = 34; m.stats.away.passes = 29;
    m.stats.home.tackles = 6; m.stats.away.tackles = 4;
    m.stats.home.possession = 96; m.stats.away.possession = 84;
    m.events.unshift('GOAL! L. Marlow 2-1 · 30\'');
    m.events.unshift('AZR corner cleared by M. Duarte');
    if (shot === 'match') {
      m.setPhase('play');
      // A pass in flight across the middle third, both teams spread out.
      const passer = m.teamPlayers('home')[3];
      const target = m.teamPlayers('home')[4];
      passer.x = 420; passer.y = 300;
      target.x = 640; target.y = 240;
      m.ball.owner = null;
      m.ball.x = 520; m.ball.y = 280; m.ball.z = 0;
      m.ball.vx = 480; m.ball.vy = -60;
      m.ball.lastTouch = 'home';
      m.ball.passTarget = target;
      m.controlled = target;
      m.players[5].x = 700; m.players[5].y = 420; // Falcons keeper up the pitch
      m.players[6].x = 560; m.players[6].y = 380;
      m.players[7].x = 480; m.players[7].y = 480;
      m.players[8].x = 380; m.players[8].y = 200;
      m.players[9].x = 300; m.players[9].y = 340;
      m.players[0].x = 60; m.players[0].y = 320;
      m.players[1].x = 300; m.players[1].y = 140;
      m.players[2].x = 330; m.players[2].y = 500;
    } else if (shot === 'goal') {
      m.setPhase('goal');
      m.phaseT = 0.8;
      m.lastGoal = { team: 'home', scorer: 'L. Marlow', minute: '30\'' };
      m.crowdExcite = 1;
      m.ball.x = PITCH.W + 12; m.ball.y = PITCH.H / 2; m.ball.z = 0;
      m.ball.vx = 0; m.ball.vy = 0;
      renderer.burst(renderer.canvas.width / 2, renderer.canvas.height * 0.3);
    } else {
      m.winner = 'home';
      m.setPhase('fulltime');
    }
    game.screen = 'match';
  } else if (shot === 'penalty') {
    game.penalty = new PenaltyShootout(DIFFICULTY.pro, sounds);
    game.penalty.score.you = 2; game.penalty.score.cpu = 1;
    game.penalty.round = 3;
    game.penalty.message = 'Round 3 — aim with the mouse, hold SPACE to charge, release to shoot';
    game.screen = 'penalty';
  }
}

stageShot();
announce('Kickoff Kings loaded. Press Enter or click to play.');
// Exposed for automated play-testing (and for curious players in devtools).
window.__kickoff = game;
requestAnimationFrame(frame);

// Surface any runtime error into the page so a headless check can see it.
window.addEventListener('error', (e) => {
  const el = document.getElementById('errlog');
  if (el) el.textContent += `ERROR: ${e.message} @ ${e.filename}:${e.lineno}\n`;
});
