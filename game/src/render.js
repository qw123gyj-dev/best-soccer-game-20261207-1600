// render.js — everything the eye sees, drawn on one canvas. The world is
// 1000x640 of pitch inside a 46-unit apron of stands; the view transform
// scales that whole arena to fit the window. Crowd dots are pre-rolled once
// so the stands look the same every frame, and they jump when a goal goes in.
import { CONTROLS, MATCH, MODES, PITCH, TEAMS } from './config.js';

const VIEW_W = PITCH.W + PITCH.MARGIN * 2;
const VIEW_H = PITCH.H + PITCH.MARGIN * 2;

function mulberry(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.crowd = this.buildCrowd();
    this.particles = []; // goal confetti
  }

  buildCrowd() {
    const rnd = mulberry(20261207);
    const dots = [];
    const palette = ['#ffd166', '#ef476f', '#06d6a0', '#f4f1de', '#118ab2', '#ff9f1c', '#e63946', '#ffffff'];
    for (let side = 0; side < 4; side++) {
      for (let i = 0; i < 260; i++) {
        let x, y;
        if (side === 0) { x = rnd() * VIEW_W; y = rnd() * 34 + 4; }
        else if (side === 1) { x = rnd() * VIEW_W; y = VIEW_H - rnd() * 34 - 8; }
        else if (side === 2) { x = rnd() * 34 + 4; y = rnd() * VIEW_H; }
        else { x = VIEW_W - rnd() * 34 - 8; y = rnd() * VIEW_H; }
        dots.push({ x, y, c: palette[Math.floor(rnd() * palette.length)], ph: rnd() * 6.28, s: 2.2 + rnd() * 1.8 });
      }
    }
    return dots;
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(this.canvas.clientWidth * dpr);
    this.canvas.height = Math.floor(this.canvas.clientHeight * dpr);
  }

  view() {
    const cw = this.canvas.width, ch = this.canvas.height;
    const scale = Math.min(cw / VIEW_W, ch / VIEW_H);
    return { scale, ox: (cw - VIEW_W * scale) / 2, oy: (ch - VIEW_H * scale) / 2 };
  }

  toScreen(v, x, y) { return { x: v.ox + x * v.scale, y: v.oy + y * v.scale }; }
  toWorld(v, sx, sy) { return { x: (sx - v.ox) / v.scale, y: (sy - v.oy) / v.scale }; }

  // ---- the arena -----------------------------------------------------------
  drawArena(ctx, v, time, excite) {
    const s = v.scale;
    // Stands.
    ctx.fillStyle = '#1d3557';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.fillStyle = '#243b5e';
    ctx.fillRect(v.ox, v.oy, VIEW_W * s, VIEW_H * s);
    // Crowd dots, bouncing with excitement after a goal.
    for (const d of this.crowd) {
      const jump = excite > 0 ? Math.abs(Math.sin(time * 9 + d.ph)) * 7 * excite : 0;
      ctx.fillStyle = d.c;
      ctx.beginPath();
      ctx.arc(v.ox + d.x * s, v.oy + (d.y - jump) * s, d.s * s * 0.9, 0, 6.29);
      ctx.fill();
    }
    // Advertising boards between stands and pitch.
    ctx.fillStyle = '#f4f1de';
    ctx.font = `bold ${Math.max(9, 11 * s)}px sans-serif`;
    ctx.textAlign = 'center';
    const ads = ['KICKOFF KINGS', 'COMET COLA', 'FALCON AIR', 'MAKE.FUN CUP', 'STARDUST BOOTS', 'GOAL! ENERGY'];
    for (let i = 0; i < 6; i++) {
      ctx.fillText(ads[i], v.ox + (120 + i * 170) * s, v.oy + (PITCH.MARGIN - 8) * s);
    }
    this.drawPitch(ctx, v, time);
  }

  drawPitch(ctx, v, time) {
    const s = v.scale;
    const px = v.ox + PITCH.MARGIN * s, py = v.oy + PITCH.MARGIN * s;
    const pw = PITCH.W * s, ph = PITCH.H * s;
    // Mowed stripes.
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? '#2a9d4a' : '#2fbf5a';
      ctx.fillRect(px + (i * PITCH.W / 10) * s, py, (PITCH.W / 10) * s + 1, ph);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1.5, 2.5 * s);
    // Touchlines and halfway line.
    ctx.strokeRect(px, py, pw, ph);
    ctx.beginPath(); ctx.moveTo(px + pw / 2, py); ctx.lineTo(px + pw / 2, py + ph); ctx.stroke();
    // Centre circle and spot.
    ctx.beginPath(); ctx.arc(px + pw / 2, py + ph / 2, 78 * s, 0, 6.29); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(px + pw / 2, py + ph / 2, 4 * s, 0, 6.29); ctx.fill();
    // Penalty boxes, six-yard boxes, penalty spots, arcs.
    for (const dir of [1, -1]) {
      const gx = dir === 1 ? px : px + pw;
      const sign = dir === 1 ? 1 : -1;
      ctx.strokeRect(gx, py + ph / 2 - 150 * s, sign * 140 * s, 300 * s);
      ctx.strokeRect(gx, py + ph / 2 - 80 * s, sign * 55 * s, 160 * s);
      ctx.beginPath(); ctx.arc(gx + sign * 100 * s, py + ph / 2, 4 * s, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.arc(gx + sign * 100 * s, py + ph / 2, 62 * s, dir === 1 ? -0.9 : Math.PI - 0.9, dir === 1 ? 0.9 : Math.PI + 0.9); ctx.stroke();
      // Corner arcs.
      for (const cy of [py, py + ph]) {
        ctx.beginPath(); ctx.arc(gx, cy, 14 * s, 0, 6.29); ctx.stroke();
      }
    }
    // Goals: white frames with netting behind the line.
    for (const dir of [1, -1]) {
      const gx = dir === 1 ? px : px + pw;
      const gy = py + ph / 2 - (PITCH.GOAL_W / 2) * s;
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(gx - (dir === 1 ? PITCH.GOAL_D * s : 0), gy, PITCH.GOAL_D * s, PITCH.GOAL_W * s);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, 4 * s);
      ctx.strokeRect(gx - (dir === 1 ? PITCH.GOAL_D * s : 0), gy, PITCH.GOAL_D * s, PITCH.GOAL_W * s);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = Math.max(1, 1.2 * s);
      for (let i = 1; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(gx - (dir === 1 ? PITCH.GOAL_D * s : 0) + (i * PITCH.GOAL_D / 5) * s, gy);
        ctx.lineTo(gx - (dir === 1 ? PITCH.GOAL_D * s : 0) + (i * PITCH.GOAL_D / 5) * s, gy + PITCH.GOAL_W * s);
        ctx.stroke();
      }
    }
  }

  drawBall(ctx, v, ball, time) {
    const s = v.scale;
    const bx = v.ox + (PITCH.MARGIN + ball.x) * s;
    const by = v.oy + (PITCH.MARGIN + ball.y) * s;
    // Shadow stays on the grass; the ball floats above it by its height.
    const shR = Math.max(2, (MATCH.BALL_RADIUS - ball.z * 0.02) * s);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(bx, by, shR * 1.3, shR * 0.7, 0, 0, 6.29); ctx.fill();
    const lift = ball.z * s * 0.9;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(bx, by - lift, MATCH.BALL_RADIUS * s * 1.15, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = Math.max(1, 1.4 * s);
    ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(bx, by - lift, 2.4 * s, 0, 6.29); ctx.fill();
    // Motion trail when the ball is flying.
    const sp = Math.hypot(ball.vx, ball.vy);
    if (sp > 320) {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = Math.max(1.5, 3 * s);
      ctx.beginPath();
      ctx.moveTo(bx, by - lift);
      ctx.lineTo(bx - ball.vx * 0.045 * s, by - lift - ball.vy * 0.045 * s);
      ctx.stroke();
    }
  }

  drawPlayer(ctx, v, p, controlled, time) {
    const s = v.scale;
    const x = v.ox + (PITCH.MARGIN + p.x) * s;
    const y = v.oy + (PITCH.MARGIN + p.y) * s;
    const r = MATCH.PLAYER_RADIUS * s;
    const team = TEAMS[p.team];
    // Sliding tackle: the player stretches along the ground.
    ctx.save();
    ctx.translate(x, y);
    if (p.sliding > 0) ctx.rotate(Math.atan2(p.vy, p.vx));
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(0, r * 0.55, r * 1.05, r * 0.5, 0, 0, 6.29); ctx.fill();
    // Kit: a circle with a trim ring and the shirt number.
    ctx.fillStyle = p.dive > 0 ? team.dark : team.colour;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.29); ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = Math.max(1.5, 2.4 * s);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.max(8, 11 * s)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.num), 0, 0.5);
    // Direction tick: where the player is running.
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > 40) {
      const a = Math.atan2(p.vy, p.vx);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(1.5, 2.5 * s);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
      ctx.lineTo(Math.cos(a) * (r + 7 * s), Math.sin(a) * (r + 7 * s));
      ctx.stroke();
    }
    ctx.restore();
    // Controlled player: a bright ring and a stamina arc.
    if (p === controlled) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = Math.max(2, 3 * s);
      ctx.beginPath(); ctx.arc(x, y, r + 6 * s + Math.sin(time * 5) * 1.5 * s, 0, 6.29); ctx.stroke();
      ctx.strokeStyle = p.stamina < 25 ? '#ef476f' : '#06d6a0';
      ctx.lineWidth = Math.max(2, 3.5 * s);
      ctx.beginPath();
      ctx.arc(x, y, r + 11 * s, -Math.PI / 2, -Math.PI / 2 + (p.stamina / 100) * 6.29);
      ctx.stroke();
    }
    // Keeper dive: a stretched glove blur.
    if (p.dive > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(x, y, r * 1.5, 0, 6.29); ctx.fill();
    }
  }

  // ---- HUD -----------------------------------------------------------------
  drawScoreboard(ctx, v, match) {
    const s = v.scale;
    const cw = this.canvas.width;
    const w = 420 * s, h = 52 * s;
    const x = (cw - w) / 2, y = 8 * s;
    ctx.fillStyle = 'rgba(10,16,28,0.88)';
    this.roundRect(ctx, x, y, w, h, 10 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5 * s;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.max(13, 22 * s)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = TEAMS.home.colour;
    ctx.fillText('CRM', x + 52 * s, y + h / 2);
    ctx.fillStyle = '#fff';
    ctx.fillText(`${match.score.home}  -  ${match.score.away}`, x + w / 2, y + h / 2);
    ctx.fillStyle = TEAMS.away.colour;
    ctx.fillText('AZR', x + w - 52 * s, y + h / 2);
    ctx.fillStyle = '#ffd166';
    ctx.font = `bold ${Math.max(11, 17 * s)}px sans-serif`;
    ctx.fillText(match.phase === 'fulltime' ? 'FULL TIME' : match.clockLabel(), x + w / 2, y + h + 14 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `${Math.max(10, 14 * s)}px sans-serif`;
    const half = match.phase === 'fulltime' ? 'FULL TIME' : match.half === 1 ? '1ST HALF' : '2ND HALF';
    ctx.fillText(`${half} · ${match.minuteLabel()} · First to ${MATCH.FIRST_TO}`, x + w / 2, y + h + 32 * s);
  }

  drawSidePanels(ctx, v, match, modeLabel) {
    const s = v.scale;
    const cw = this.canvas.width, ch = this.canvas.height;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // Left: stamina + controlled player.
    const p = match.controlled;
    ctx.fillStyle = 'rgba(10,16,28,0.85)';
    this.roundRect(ctx, 10 * s, 10 * s, 190 * s, 74 * s, 8 * s); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.font = `bold ${Math.max(11, 15 * s)}px sans-serif`;
    ctx.fillText(`YOU · #${p.num} ${p.name}`, 20 * s, 30 * s);
    ctx.fillStyle = '#fff';
    ctx.font = `${Math.max(10, 13 * s)}px sans-serif`;
    ctx.fillText(`Stamina ${Math.round(p.stamina)}%`, 20 * s, 50 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(20 * s, 58 * s, 170 * s, 8 * s);
    ctx.fillStyle = p.stamina < 25 ? '#ef476f' : '#06d6a0';
    ctx.fillRect(20 * s, 58 * s, 170 * s * (p.stamina / 100), 8 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = `${Math.max(9, 12 * s)}px sans-serif`;
    ctx.fillText('Q switch · SPACE shoot · C tackle', 20 * s, 76 * s);
    // Right: mode + stats.
    ctx.fillStyle = 'rgba(10,16,28,0.85)';
    this.roundRect(ctx, cw - 200 * s, 10 * s, 190 * s, 96 * s, 8 * s); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.font = `bold ${Math.max(11, 15 * s)}px sans-serif`;
    ctx.fillText(modeLabel, cw - 190 * s, 30 * s);
    ctx.fillStyle = '#fff';
    ctx.font = `${Math.max(10, 13 * s)}px sans-serif`;
    const st = match.stats;
    const posH = st.home.possession + st.away.possession > 0
      ? Math.round(100 * st.home.possession / (st.home.possession + st.away.possession)) : 50;
    ctx.fillText(`Shots  CRM ${st.home.shots} — ${st.away.shots} AZR`, cw - 190 * s, 50 * s);
    ctx.fillText(`Passes CRM ${st.home.passes} — ${st.away.passes} AZR`, cw - 190 * s, 68 * s);
    ctx.fillText(`Possession ${posH}% — ${100 - posH}%`, cw - 190 * s, 86 * s);
    ctx.fillText(`Tackles ${st.home.tackles} — ${st.away.tackles}`, cw - 190 * s, 102 * s);
    // Bottom ticker: the last events.
    ctx.textAlign = 'center';
    ctx.font = `${Math.max(10, 13 * s)}px sans-serif`;
    match.events.forEach((e, i) => {
      ctx.fillStyle = `rgba(255,255,255,${0.9 - i * 0.18})`;
      ctx.fillText(e, cw / 2, ch - (14 + i * 18) * s);
    });
  }

  drawGoalBanner(ctx, match, time) {
    if (match.phase !== 'goal' || !match.lastGoal) return;
    const s = v_scale(this);
    const cw = this.canvas.width, ch = this.canvas.height;
    const pop = Math.min(1, match.phaseT * 4);
    ctx.save();
    ctx.globalAlpha = pop;
    ctx.translate(cw / 2, ch * 0.42);
    ctx.scale(pop, pop);
    ctx.fillStyle = 'rgba(10,16,28,0.9)';
    this.roundRect(ctx, -260 * s, -58 * s, 520 * s, 116 * s, 16 * s); ctx.fill();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3 * s; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.font = `bold ${Math.max(28, 54 * s)}px sans-serif`;
    ctx.fillText('GOAL!', 0, -6 * s);
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.max(13, 20 * s)}px sans-serif`;
    const g = match.lastGoal;
    ctx.fillText(`${g.scorer} · ${TEAMS[g.team].name} ${match.score.home}-${match.score.away} · ${g.minute}`, 0, 26 * s);
    ctx.restore();
  }

  drawShootCharge(ctx, v, charge) {
    if (charge <= 0) return;
    const s = v.scale;
    const cw = this.canvas.width;
    const w = 220 * s, h = 14 * s;
    const x = (cw - w) / 2, y = this.canvas.height - 52 * s;
    ctx.fillStyle = 'rgba(10,16,28,0.85)';
    this.roundRect(ctx, x - 8 * s, y - 20 * s, w + 16 * s, h + 30 * s, 8 * s); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.max(10, 13 * s)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('SHOT POWER', cw / 2, y - 6 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = charge > 0.75 ? '#ef476f' : charge > 0.45 ? '#ffd166' : '#06d6a0';
    ctx.fillRect(x, y, w * charge, h);
  }

  // ---- screens ---------------------------------------------------------------
  overlay(ctx, alpha = 0.72) {
    ctx.fillStyle = `rgba(8,12,22,${alpha})`;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  bigTitle(ctx, text, y, size, colour = '#fff') {
    const s = Math.min(this.canvas.width / 1280, this.canvas.height / 800);
    ctx.textAlign = 'center';
    ctx.fillStyle = colour;
    ctx.font = `bold ${Math.max(26, size * s)}px sans-serif`;
    ctx.fillText(text, this.canvas.width / 2, y);
  }

  menuLine(ctx, text, y, size = 18, colour = '#fff') {
    const s = Math.min(this.canvas.width / 1280, this.canvas.height / 800);
    ctx.textAlign = 'center';
    ctx.fillStyle = colour;
    ctx.font = `${Math.max(12, size * s)}px sans-serif`;
    ctx.fillText(text, this.canvas.width / 2, y);
  }

  drawTitle(ctx, time) {
    this.overlay(ctx, 0.55);
    const ch = this.canvas.height;
    this.bigTitle(ctx, 'KICKOFF KINGS', ch * 0.20, 64, '#ffd166');
    this.menuLine(ctx, 'Crimson Comets vs Azure Falcons · a 5-a-side arcade soccer game', ch * 0.20 + 34, 18, '#f4f1de');
    this.menuLine(ctx, '3 modes · 3 difficulties · 5 players a side · passing, pressing, shooting, stamina', ch * 0.20 + 62, 16, '#9fb3d1');
    this.menuLine(ctx, 'CLICK or press ENTER to play', ch * 0.62 + Math.sin(time * 4) * 3, 20, '#fff');
    this.menuLine(ctx, 'WASD move · Click pass · Hold SPACE shoot · SHIFT sprint · C tackle · Q switch', ch * 0.70, 15, '#9fb3d1');
    this.menuLine(ctx, 'Offside is OFF · First to 3 or 2-minute halves · Original clubs, names and sounds', ch * 0.75, 14, '#7c8aa0');
  }

  drawModeSelect(ctx, selected) {
    this.overlay(ctx, 0.62);
    const ch = this.canvas.height;
    this.bigTitle(ctx, 'PICK YOUR GAME', ch * 0.18, 44);
    const keys = Object.keys(MODES);
    keys.forEach((k, i) => {
      const y = ch * 0.34 + i * 92;
      const s = Math.min(this.canvas.width / 1280, this.canvas.height / 800);
      if (i === selected) {
        ctx.fillStyle = 'rgba(255,209,102,0.16)';
        this.roundRect(ctx, this.canvas.width / 2 - 330 * s, y - 34 * s, 660 * s, 72 * s, 12 * s);
        ctx.fill();
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2 * s; ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = i === selected ? '#ffd166' : '#fff';
      ctx.font = `bold ${Math.max(16, 26 * s)}px sans-serif`;
      ctx.fillText(MODES[k].label, this.canvas.width / 2, y);
      ctx.fillStyle = '#c9d4e6';
      ctx.font = `${Math.max(11, 15 * s)}px sans-serif`;
      ctx.fillText(MODES[k].blurb, this.canvas.width / 2, y + 24 * s);
    });
    this.menuLine(ctx, '↑ ↓ or click to choose · ENTER to confirm · ESC to go back', ch * 0.72, 15, '#9fb3d1');
  }

  drawDifficultySelect(ctx, selected) {
    this.overlay(ctx, 0.62);
    const ch = this.canvas.height;
    this.bigTitle(ctx, 'PICK YOUR LEVEL', ch * 0.18, 44);
    const keys = ['amateur', 'pro', 'world'];
    keys.forEach((k, i) => {
      const y = ch * 0.34 + i * 92;
      const s = Math.min(this.canvas.width / 1280, this.canvas.height / 800);
      if (i === selected) {
        ctx.fillStyle = 'rgba(255,209,102,0.16)';
        this.roundRect(ctx, this.canvas.width / 2 - 330 * s, y - 34 * s, 660 * s, 72 * s, 12 * s);
        ctx.fill();
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2 * s; ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = i === selected ? '#ffd166' : '#fff';
      ctx.font = `bold ${Math.max(16, 26 * s)}px sans-serif`;
      ctx.fillText(k.toUpperCase(), this.canvas.width / 2, y);
      ctx.fillStyle = '#c9d4e6';
      ctx.font = `${Math.max(11, 15 * s)}px sans-serif`;
      ctx.fillText(['Gentle pressing, slow reactions — learn the ropes.',
        'Even pace. The Falcons press in pairs and shoot on sight.',
        'Fast, ruthless, clinical. One loose pass and you pay.'][i], this.canvas.width / 2, y + 24 * s);
    });
    this.menuLine(ctx, '↑ ↓ or click to choose · ENTER to confirm · ESC to go back', ch * 0.72, 15, '#9fb3d1');
  }

  drawPause(ctx) {
    this.overlay(ctx, 0.6);
    const ch = this.canvas.height;
    this.bigTitle(ctx, 'PAUSED', ch * 0.34, 52);
    this.menuLine(ctx, 'P / ESC resume · R restart match · M mute · Q quit to title', ch * 0.44, 17, '#c9d4e6');
  }

  drawFulltime(ctx, match) {
    this.overlay(ctx, 0.78);
    const ch = this.canvas.height, cw = this.canvas.width;
    const s = Math.min(cw / 1280, ch / 800);
    const title = match.winner === 'draw' ? 'FULL TIME — A DRAW'
      : match.winner === 'home' ? 'FULL TIME — COMETS WIN!' : 'FULL TIME — FALCONS WIN';
    this.bigTitle(ctx, title, ch * 0.18, 46, match.winner === 'home' ? '#ffd166' : '#fff');
    this.bigTitle(ctx, `${TEAMS.home.short} ${match.score.home} — ${match.score.away} ${TEAMS.away.short}`, ch * 0.27, 40);
    const st = match.stats;
    const posH = st.home.possession + st.away.possession > 0
      ? Math.round(100 * st.home.possession / (st.home.possession + st.away.possession)) : 50;
    const rows = [
      ['Shots', st.home.shots, st.away.shots],
      ['Passes', st.home.passes, st.away.passes],
      ['Tackles', st.home.tackles, st.away.tackles],
      ['Possession %', `${posH}%`, `${100 - posH}%`],
    ];
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.max(13, 19 * s)}px sans-serif`;
    ctx.fillStyle = '#ffd166';
    ctx.fillText('MATCH STATS', cw / 2, ch * 0.38);
    rows.forEach((r, i) => {
      const y = ch * 0.44 + i * 34 * s;
      ctx.fillStyle = '#fff';
      ctx.font = `${Math.max(12, 17 * s)}px sans-serif`;
      ctx.fillText(String(r[0]), cw / 2, y);
      ctx.fillStyle = TEAMS.home.colour;
      ctx.fillText(String(r[1]), cw / 2 - 150 * s, y);
      ctx.fillStyle = TEAMS.away.colour;
      ctx.fillText(String(r[2]), cw / 2 + 150 * s, y);
    });
    this.menuLine(ctx, 'ENTER play again · ESC back to title', ch * 0.68, 17, '#c9d4e6');
  }

  drawHalftime(ctx, match) {
    this.overlay(ctx, 0.6);
    const ch = this.canvas.height;
    this.bigTitle(ctx, 'HALF TIME', ch * 0.36, 52, '#ffd166');
    this.bigTitle(ctx, `${TEAMS.home.short} ${match.score.home} — ${match.score.away} ${TEAMS.away.short}`, ch * 0.46, 36);
    this.menuLine(ctx, 'Second half kicks off shortly…', ch * 0.56, 16, '#c9d4e6');
  }

  // Penalty shootout and training draw on top of the pitch.
  drawPenalty(ctx, v, pen, mouse) {
    const s = v.scale;
    ctx.fillStyle = 'rgba(10,16,28,0.88)';
    this.roundRect(ctx, 10 * s, 10 * s, 300 * s, 66 * s, 8 * s); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.font = `bold ${Math.max(12, 16 * s)}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(`PENALTY SHOOTOUT · ROUND ${Math.min(pen.round, 5)}/5`, 20 * s, 32 * s);
    ctx.fillStyle = '#fff';
    ctx.font = `${Math.max(11, 14 * s)}px sans-serif`;
    ctx.fillText(`YOU ${pen.score.you} — ${pen.score.cpu} FALCONS · Best ${pen.best}`, 20 * s, 54 * s);
    // Aim marker.
    if (pen.phase === 'aim' && pen.turn === 'you') {
      const ax = v.ox + (PITCH.MARGIN + pen.aim.x) * s;
      const ay = v.oy + (PITCH.MARGIN + pen.aim.y) * s;
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.5 * s;
      ctx.beginPath(); ctx.arc(ax, ay, 16 * s, 0, 6.29); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ax - 22 * s, ay); ctx.lineTo(ax + 22 * s, ay);
      ctx.moveTo(ax, ay - 22 * s); ctx.lineTo(ax, ay + 22 * s);
      ctx.stroke();
    }
    // Power bar.
    if (pen.phase === 'power') this.drawShootCharge(ctx, v, pen.power);
    // Message line.
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.max(12, 17 * s)}px sans-serif`;
    ctx.fillText(pen.message, this.canvas.width / 2, this.canvas.height - 18 * s);
    if (pen.done) {
      this.overlay(ctx, 0.6);
      this.bigTitle(ctx, pen.message, this.canvas.height * 0.4, 44, '#ffd166');
      this.menuLine(ctx, `Final score: YOU ${pen.score.you} — ${pen.score.cpu} FALCONS · Best ${pen.best}`, this.canvas.height * 0.5, 18);
      this.menuLine(ctx, 'ENTER shoot again · ESC back to title', this.canvas.height * 0.58, 16, '#c9d4e6');
    }
  }

  drawTraining(ctx, v, tr) {
    const s = v.scale;
    ctx.fillStyle = 'rgba(10,16,28,0.88)';
    this.roundRect(ctx, 10 * s, 10 * s, 320 * s, 88 * s, 8 * s); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.font = `bold ${Math.max(12, 16 * s)}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('TRAINING GROUND', 20 * s, 32 * s);
    ctx.fillStyle = '#fff';
    ctx.font = `${Math.max(11, 14 * s)}px sans-serif`;
    ctx.fillText(`Time ${Math.max(0, Math.ceil(tr.timeLeft))}s · Juggles ${tr.juggles} (best ${tr.bestJuggle})`, 20 * s, 54 * s);
    ctx.fillText(`Targets ${tr.targetsHit} · Shots ${tr.shotsTaken} · [1] juggle [2] targets`, 20 * s, 74 * s);
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.max(12, 17 * s)}px sans-serif`;
    ctx.fillStyle = '#fff';
    ctx.fillText(tr.message, this.canvas.width / 2, this.canvas.height - 18 * s);
    if (tr.done) {
      this.overlay(ctx, 0.6);
      this.bigTitle(ctx, 'SESSION OVER', this.canvas.height * 0.4, 44, '#ffd166');
      this.menuLine(ctx, tr.message, this.canvas.height * 0.5, 18);
      this.menuLine(ctx, 'ENTER train again · ESC back to title', this.canvas.height * 0.58, 16, '#c9d4e6');
    }
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Goal confetti burst, spawned by main.js on a goal.
  burst(x, y) {
    for (let i = 0; i < 90; i++) {
      this.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 520, vy: -Math.random() * 420 - 60,
        life: 1.4 + Math.random(), age: 0,
        c: ['#ffd166', '#ef476f', '#06d6a0', '#118ab2', '#fff'][i % 5],
      });
    }
  }

  drawParticles(ctx, dt) {
    for (const p of this.particles) {
      p.age += dt;
      p.vy += 500 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x, p.y, 5, 5);
    }
    ctx.globalAlpha = 1;
  }
}

function v_scale(renderer) {
  return Math.min(renderer.canvas.width / VIEW_W, renderer.canvas.height / VIEW_H);
}
