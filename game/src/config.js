// config.js — every tunable number of Kickoff Kings lives here, so a balance
// change never means hunting through the engine. No other file hard-codes a
// pitch size, a speed, a colour or a difficulty value.
export const PITCH = {
  W: 1000,
  H: 640,
  MARGIN: 46,          // grass apron between the pitch lines and the stands
  GOAL_W: 190,         // mouth of the goal, in pitch units
  GOAL_D: 36,          // depth of the goal box drawn behind the line
  CROSSBAR_Z: 46,      // a shot must be under this height to count
  POST_R: 5,
};

export const TEAMS = {
  home: {
    name: 'Crimson Comets', short: 'CRM', colour: '#e63946', trim: '#ffd166',
    dark: '#8f1d27', kit: '#e63946',
  },
  away: {
    name: 'Azure Falcons', short: 'AZR', colour: '#2a7fbf', trim: '#f4f1de',
    dark: '#174a73', kit: '#2a7fbf',
  },
};

// 5-a-side formations: one keeper plus four outfielders, given as fractions
// of the pitch (x from the team's own goal, y from the top touchline).
export const FORMATIONS = {
  home: [
    { role: 'GK', x: 0.045, y: 0.50, num: 1, name: 'R. Vane' },
    { role: 'DF', x: 0.24, y: 0.26, num: 2, name: 'T. Okafor' },
    { role: 'DF', x: 0.24, y: 0.74, num: 3, name: 'M. Duarte' },
    { role: 'MF', x: 0.46, y: 0.50, num: 8, name: 'K. Sato' },
    { role: 'FW', x: 0.66, y: 0.50, num: 9, name: 'L. Marlow' },
  ],
  away: [
    { role: 'GK', x: 0.955, y: 0.50, num: 1, name: 'J. Holt' },
    { role: 'DF', x: 0.76, y: 0.26, num: 4, name: 'P. Novak' },
    { role: 'DF', x: 0.76, y: 0.74, num: 5, name: 'S. Lindt' },
    { role: 'MF', x: 0.54, y: 0.50, num: 7, name: 'A. Ferro' },
    { role: 'FW', x: 0.34, y: 0.50, num: 10, name: 'D. Reyes' },
  ],
};

export const DIFFICULTY = {
  amateur: { label: 'Amateur', aiSpeed: 0.80, aiReact: 0.55, gkSkill: 0.55, aiShot: 0.45, blurb: 'Gentle pressing, slow reactions — learn the ropes.' },
  pro: { label: 'Pro', aiSpeed: 1.00, aiReact: 0.80, gkSkill: 0.75, aiShot: 0.65, blurb: 'Even pace. The Falcons press in pairs and shoot on sight.' },
  world: { label: 'World Class', aiSpeed: 1.16, aiReact: 1.00, gkSkill: 0.92, aiShot: 0.85, blurb: 'Fast, ruthless, clinical. One loose pass and you pay.' },
};

export const MATCH = {
  HALF_SECONDS: 120,     // two 2-minute halves
  FIRST_TO: 3,            // first to 3 ends the match early
  PLAYER_RADIUS: 13,
  BALL_RADIUS: 7,
  WALK_SPEED: 235,
  SPRINT_SPEED: 330,
  SPRINT_DRAIN: 34,       // stamina per second while sprinting
  STAMINA_REGEN: 15,
  TACKLE_RANGE: 30,
  TACKLE_COOLDOWN: 1.4,
  PASS_SPEED: 520,
  SHOT_MAX_SPEED: 780,
  BALL_FRICTION: 0.62,    // per-second velocity retention on the ground
  GRAVITY_Z: 620,         // vertical pull on a rising ball
  CROWD_ROWS: 5,
};

export const MODES = {
  quick: { label: 'Quick Match', blurb: '5v5 · 2-minute halves · first to 3 wins' },
  penalty: { label: 'Penalty Shootout', blurb: '5 rounds each · aim with the mouse, hold to charge power' },
  training: { label: 'Training Ground', blurb: 'Keepy-uppy juggles + target practice · beat your best' },
};

export const CONTROLS = [
  ['WASD / Arrows', 'Move'],
  ['Mouse click', 'Pass to teammate'],
  ['Hold SPACE, release', 'Shoot (ball rises)'],
  ['SHIFT', 'Sprint (drains stamina)'],
  ['C / Right-click', 'Slide tackle'],
  ['Q / TAB', 'Switch player'],
  ['P / ESC', 'Pause'],
];
