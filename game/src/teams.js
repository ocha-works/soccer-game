// The two teams: who they are, where they stand, how they move, and the AI
// that drives everyone except the player-controlled striker.

import { PITCH, PITCH_CENTER } from './pitch.js';

export const TEAMS = {
  blue: {
    name: 'Harbor Blues',
    short: 'BLU',
    kit: '#2563eb',
    kitDark: '#1e40af',
    trim: '#ffffff',
    attacksRight: true,
  },
  red: {
    name: 'Sunset Reds',
    short: 'RED',
    kit: '#dc2626',
    kitDark: '#991b1b',
    trim: '#ffe9a8',
    attacksRight: false,
  },
};

// Formation anchors as fractions of the pitch, from each team's own goal
// outward: goalkeeper, defender, midfielder, striker, striker.
const FORMATION = [
  { fx: 0.06, fy: 0.5, role: 'GK' },
  { fx: 0.26, fy: 0.5, role: 'DF' },
  { fx: 0.5, fy: 0.32, role: 'MF' },
  { fx: 0.68, fy: 0.68, role: 'FW' },
  { fx: 0.72, fy: 0.34, role: 'FW' },
];

export function anchorFor(team, index, ball) {
  const base = FORMATION[index];
  const fx = team.attacksRight ? base.fx : 1 - base.fx;
  let ax = PITCH.x + PITCH.w * fx;
  let ay = PITCH.y + PITCH.h * base.fy;
  // Everyone leans toward the ball a little, so the shape shifts with play.
  const lean = index === 0 ? 0.06 : 0.22;
  ax += (ball.x - ax) * lean;
  ay += (ball.y - ay) * lean * 0.6;
  return { x: ax, y: ay };
}

export function makePlayer(team, index, number) {
  const anchor = anchorFor(team, index, { x: PITCH_CENTER.x, y: PITCH_CENTER.y });
  return {
    team: team === TEAMS.blue ? 'blue' : 'red',
    number,
    role: FORMATION[index].role,
    x: anchor.x,
    y: anchor.y,
    vx: 0,
    vy: 0,
    facing: team.attacksRight ? 0 : Math.PI,
    stamina: 100,
    sprinting: false,
    kickCooldown: 0,
    controlled: false,
  };
}

export function makeTeams() {
  const blue = [1, 2, 8, 9, 7].map((n, i) => makePlayer(TEAMS.blue, i, n));
  const red = [1, 4, 6, 11, 5].map((n, i) => makePlayer(TEAMS.red, i, n));
  // The player drives the Blues #9 striker (index 3), the one nearest the
  // ball at kickoff.
  blue[3].controlled = true;
  return { blue, red };
}
export function controlledPlayer(teams) {
  return teams.blue.find((p) => p.controlled) ?? teams.blue[3];
}

export function setControlled(teams, player) {
  for (const p of teams.blue) p.controlled = false;
  player.controlled = true;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function moveToward(player, tx, ty, dt, speedScale = 1) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return;
  const tired = player.stamina < 30 ? 0.55 + player.stamina / 60 : 1;
  const speed = 205 * speedScale * tired;
  const step = Math.min(dist, speed * dt);
  player.x += (dx / dist) * step;
  player.y += (dy / dist) * step;
  player.facing = Math.atan2(dy, dx);
  player.x = clamp(player.x, PITCH.x - 20, PITCH.x + PITCH.w + 20);
  player.y = clamp(player.y, PITCH.y + 8, PITCH.y + PITCH.h - 8);
}

function nearestToBall(players, ball) {
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    const d = Math.hypot(p.x - ball.x, p.y - ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return { player: best, dist: bestD };
}

// --- Goalkeeper ---------------------------------------------------------
// Stays on the goal line, shuffles with the ball, and rushes out when a
// shot is flying at the goal.
export function updateGoalkeeper(keeper, team, ball, dt) {
  const goalX = team.attacksRight ? PITCH.x : PITCH.x + PITCH.w;
  const lineX = team.attacksRight ? goalX + 26 : goalX - 26;
  const targetY = clamp(
    PITCH_CENTER.y + (ball.y - PITCH_CENTER.y) * 0.42,
    PITCH_CENTER.y - PITCH.goalHalf + 14,
    PITCH_CENTER.y + PITCH.goalHalf - 14,
  );
  const incoming =
    ball.speed() > 380 &&
    ((team.attacksRight && ball.vx < -80) || (!team.attacksRight && ball.vx > 80));
  if (incoming && Math.abs(ball.x - goalX) < 340) {
    // Dive at the ball's line: fast, committed, and fallible.
    moveToward(keeper, ball.x, ball.y, dt, 1.45);
  } else {
    moveToward(keeper, lineX, targetY, dt, 0.9);
  }
}

// --- Outfield AI --------------------------------------------------------
// One shared brain for both sides: chase when closest, hold shape otherwise,
// and when carrying the ball, dribble, pass under pressure, shoot in range.
export function updateOutfieldAI(player, team, teams, ball, dt, isBlueSide) {
  const mates = isBlueSide ? teams.blue : teams.red;
  const foes = isBlueSide ? teams.red : teams.blue;
  const attackGoalX = team.attacksRight ? PITCH.x + PITCH.w : PITCH.x;
  const hasBall =
    ball.lastTouch === player.team &&
    Math.hypot(player.x - ball.x, player.y - ball.y) < 30 &&
    ball.speed() < 420;
  const anchor = anchorFor(team, mates.indexOf(player), ball);
  const { dist: foeDist } = nearestToBall(foes, ball);
  const { player: closestMate, dist: mateDist } = nearestToBall(mates, ball);
  const iAmClosest = closestMate === player;

  if (hasBall) {
    return carryBall(player, team, teams, ball, dt, attackGoalX, foeDist);
  }
  if (iAmClosest && ball.lastTouch !== player.team) {
    // Press the carrier.
    moveToward(player, ball.x, ball.y, dt, 1.12);
    return 'press';
  }
  if (iAmClosest && ball.speed() < 60) {
    // Loose ball: go and win it.
    moveToward(player, ball.x, ball.y, dt, 1.05);
    return 'chase';
  }
  // Hold the shape, drifting toward the anchor.
  moveToward(player, anchor.x, anchor.y, dt, 0.75);
  return 'shape';
}

function carryBall(player, team, teams, ball, dt, attackGoalX, foeDist) {
  const mates = team === TEAMS.blue ? teams.blue : teams.red;
  const goalDist = Math.hypot(attackGoalX - ball.x, PITCH_CENTER.y - ball.y);
  const pressed = foeDist < 64;
  // Shoot when close and roughly central.
  if (goalDist < 250 && Math.abs(ball.y - PITCH_CENTER.y) < 150) {
    const aimY = PITCH_CENTER.y + (ball.y < PITCH_CENTER.y ? -52 : 52);
    ball.kick(ball.x, ball.y, attackGoalX, aimY, 720, 0.55, player.team);
    player.kickCooldown = 0.7;
    return 'shoot';
  }
  // Pass when pressed: the most open mate ahead of the ball.
  if (pressed) {
    let best = null;
    let bestScore = -Infinity;
    for (const mate of mates) {
      if (mate === player) continue;
      const ahead = team.attacksRight ? mate.x > ball.x - 20 : mate.x < ball.x + 20;
      const openness = 200 - Math.hypot(mate.x - ball.x, mate.y - ball.y) * 0.4;
      const score = openness + (ahead ? 90 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    if (best) {
      ball.passTo(ball.x, ball.y, best.x + best.vx * 0.2, best.y + best.vy * 0.2, player.team);
      player.kickCooldown = 0.6;
      return 'pass';
    }
  }
  // Otherwise dribble at the goal, steering away from the nearest foe.
  const { player: foe } = nearestToBall(
    team === TEAMS.blue ? teams.red : teams.blue,
    ball,
  );
  let tx = attackGoalX;
  let ty = PITCH_CENTER.y + (ball.y - PITCH_CENTER.y) * 0.5;
  if (foe && Math.hypot(foe.x - ball.x, foe.y - ball.y) < 90) {
    ty += ball.y < foe.y ? -70 : 70;
  }
  moveToward(player, tx, ty, dt, 0.95);
  // Keep the ball glued to the carrier's feet.
  const dx = ball.x - player.x;
  const dy = ball.y - player.y;
  const d = Math.hypot(dx, dy);
  if (d > 16) {
    ball.x = player.x + (dx / d) * 16;
    ball.y = player.y + (dy / d) * 16;
  }
  return 'dribble';
}

// --- Stamina ------------------------------------------------------------
export function updateStamina(player, dt) {
  if (player.sprinting && player.stamina > 0) {
    player.stamina = Math.max(0, player.stamina - 26 * dt);
  } else {
    player.stamina = Math.min(100, player.stamina + 13 * dt);
  }
}

// --- Drawing ------------------------------------------------------------
export function drawPlayer(ctx, player) {
  const team = TEAMS[player.team];
  const tired = player.stamina < 25;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(player.x, player.y + 13, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Controlled-player ring.
  if (player.controlled) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(player.x, player.y, 19, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(player.x, player.y - 30);
    ctx.lineTo(player.x - 6, player.y - 40);
    ctx.lineTo(player.x + 6, player.y - 40);
    ctx.closePath();
    ctx.fill();
  }
  // Body: a kit-coloured disc with a trim ring and the shirt number.
  ctx.fillStyle = team.kit;
  ctx.beginPath();
  ctx.arc(player.x, player.y, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Facing tick, so the direction of play reads at a glance.
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(player.x, player.y);
  ctx.lineTo(player.x + Math.cos(player.facing) * 16, player.y + Math.sin(player.facing) * 16);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(player.number), player.x, player.y + 0.5);
  // Low stamina shows as a small amber bar under the player.
  if (tired) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(player.x - 12, player.y + 18, 24, 4);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(player.x - 12, player.y + 18, 24 * (player.stamina / 100), 4);
  }
}
