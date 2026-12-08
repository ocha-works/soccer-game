// Harbor Kick: the game loop, the match state machine, the scoreboard and
// clock, the player's own kicks and passes, and the screenshot setups the
// maker uses for the entry images (?shot=start|play|goal|end).

import { PITCH, PITCH_CENTER, drawStands, drawPitch, drawGoals } from './pitch.js';
import { Ball } from './ball.js';
import {
  TEAMS,
  makeTeams,
  controlledPlayer,
  setControlled,
  updateGoalkeeper,
  updateOutfieldAI,
  updateStamina,
  drawPlayer,
} from './teams.js';
import { InputState } from './input.js';
import { SoundBoard } from './sound.js';

const WIDTH = 1280;
const HEIGHT = 720;
const MATCH_SECONDS = 90;
const WIN_SCORE = 3;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const input = new InputState(canvas);
const sound = new SoundBoard();

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

const game = {
  phase: 'title', // title | play | goal | end
  paused: false,
  teams: makeTeams(),
  ball: new Ball(),
  score: { blue: 0, red: 0 },
  clock: MATCH_SECONDS,
  goalTimer: 0,
  goalScorer: null,
  excitement: 0,
  time: 0,
  message: '',
  kickoffTeam: 'blue',
};

function resetPositions(kickoffTeam) {
  game.teams = makeTeams();
  // The player always drives the Blues #9 striker.
  setControlled(game.teams, game.teams.blue[3]);
  game.ball.reset();
  game.ball.lastTouch = kickoffTeam;
  game.kickoffTeam = kickoffTeam;
}

function startMatch() {
  game.score = { blue: 0, red: 0 };
  game.clock = MATCH_SECONDS;
  game.excitement = 0;
  game.message = '';
  resetPositions('blue');
  game.phase = 'play';
  sound.ensure();
  sound.playWhistle(1);
  announce('Kick off! Harbor Blues against Sunset Reds. Ninety seconds, first to three.');
}

function endMatch(reason) {
  game.phase = 'end';
  game.message = reason;
  sound.playWhistle(3);
  const { blue, red } = game.score;
  announce(
    blue === red
      ? `Full time. ${blue} all. A draw.`
      : `Full time. Harbor Blues ${blue}, Sunset Reds ${red}.`,
  );
}

function scoreGoal(team) {
  game.score[team] += 1;
  game.goalScorer = team;
  game.phase = 'goal';
  game.goalTimer = 2.6;
  game.excitement = 1;
  sound.playGoalCheer();
  sound.playWhistle(2);
  const scorer = TEAMS[team];
  announce(`Goal! ${scorer.name} score. ${game.score.blue} to ${game.score.red}.`);
}

function announce(text) {
  statusEl.textContent = text;
}

function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// --- The player's own moves --------------------------------------------
// The controlled Blue dribbles, passes to a mate, or shoots at the goal.
function updateControlledPlayer(dt) {
  const player = controlledPlayer(game.teams);
  const move = input.moveVector();
  player.sprinting = input.down('ShiftLeft', 'ShiftRight') && (move.x !== 0 || move.y !== 0);
  const sprintScale = player.sprinting && player.stamina > 0 ? 1.55 : 1;
  const speed = 225 * sprintScale * (player.stamina < 30 ? 0.6 + player.stamina / 75 : 1);
  player.x += move.x * speed * dt;
  player.y += move.y * speed * dt;
  player.x = Math.max(PITCH.x - 16, Math.min(PITCH.x + PITCH.w + 16, player.x));
  player.y = Math.max(PITCH.y + 8, Math.min(PITCH.y + PITCH.h - 8, player.y));
  if (move.x !== 0 || move.y !== 0) player.facing = Math.atan2(move.y, move.x);
  updateStamina(player, dt);
  player.kickCooldown = Math.max(0, player.kickCooldown - dt);

  const ball = game.ball;
  const dist = Math.hypot(player.x - ball.x, player.y - ball.y);
  const nearBall = dist < 30 && ball.z < 26;
  // A click is spent on this frame whether or not a shot follows, so a
  // stale click can never fire a shot later.
  const clicked = input.consumeClick();

  // Dribble: a slow ball at the player's feet follows them.
  if (nearBall && ball.speed() < 320) {
    ball.x = player.x + Math.cos(player.facing) * 17;
    ball.y = player.y + Math.sin(player.facing) * 17;
    ball.vx *= 0.5;
    ball.vy *= 0.5;
    ball.lastTouch = 'blue';
  }

  if (player.kickCooldown > 0) return;
  if (nearBall) {
    if (input.wasPressed('Space')) {
      shootAtGoal(player);
    } else if (clicked) {
      shootAtPoint(player, input.mouse.clickX, input.mouse.clickY);
    } else if (input.wasPressed('KeyX')) {
      passToMate(player);
    }
  }
  // Switch control to the Blue nearest the ball.
  if (input.wasPressed('Tab')) {
    let best = null;
    let bestD = Infinity;
    for (const mate of game.teams.blue) {
      if (mate === player) continue;
      const d = Math.hypot(mate.x - ball.x, mate.y - ball.y);
      if (d < bestD) {
        bestD = d;
        best = mate;
      }
    }
    if (best) setControlled(game.teams, best);
  }
}

function shootAtGoal(player) {
  const ball = game.ball;
  const goalX = PITCH.x + PITCH.w;
  const aimY = PITCH_CENTER.y + (ball.y < PITCH_CENTER.y ? -46 : 46);
  ball.kick(ball.x, ball.y, goalX, aimY, 760, 0.5, 'blue');
  player.kickCooldown = 0.7;
  sound.playKick(1);
}

function shootAtPoint(player, tx, ty) {
  const ball = game.ball;
  const dist = Math.hypot(tx - ball.x, ty - ball.y);
  ball.kick(ball.x, ball.y, tx, ty, Math.min(780, 420 + dist), 0.35, 'blue');
  player.kickCooldown = 0.7;
  sound.playKick(0.9);
}

function passToMate(player) {
  const ball = game.ball;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of game.teams.blue) {
    if (mate === player) continue;
    const dx = mate.x - ball.x;
    const dy = mate.y - ball.y;
    const d = Math.hypot(dx, dy);
    const facingDot =
      (dx * Math.cos(player.facing) + dy * Math.sin(player.facing)) / (d || 1);
    const score = facingDot * 120 - d * 0.25 + (mate.x > ball.x ? 40 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  if (!best) return;
  ball.passTo(ball.x, ball.y, best.x, best.y, 'blue');
  player.kickCooldown = 0.5;
  sound.playPass();
}

// --- The match update ----------------------------------------------------
function update(dt) {
  game.time += dt;
  game.excitement = Math.max(0, game.excitement - dt * 0.25);

  if (game.phase === 'goal') {
    game.goalTimer -= dt;
    game.ball.update(dt);
    if (game.goalTimer <= 0) {
      if (game.score.blue >= WIN_SCORE || game.score.red >= WIN_SCORE) {
        endMatch(
          game.score.blue > game.score.red
            ? 'Harbor Blues take it!'
            : 'Sunset Reds take it!',
        );
      } else {
        resetPositions(game.goalScorer === 'blue' ? 'red' : 'blue');
        game.phase = 'play';
      }
    }
    return;
  }
  if (game.phase !== 'play' || game.paused) return;

  game.clock -= dt;
  if (game.clock <= 0) {
    game.clock = 0;
    endMatch(
      game.score.blue === game.score.red
        ? 'Ninety seconds up — all square.'
        : game.score.blue > game.score.red
          ? 'Harbor Blues take it!'
          : 'Sunset Reds take it!',
    );
    return;
  }

  updateControlledPlayer(dt);

  // Everyone else plays their AI.
  for (const player of game.teams.blue) {
    if (player.controlled) continue;
    if (player.role === 'GK') updateGoalkeeper(player, TEAMS.blue, game.ball, dt);
    else updateOutfieldAI(player, TEAMS.blue, game.teams, game.ball, dt, true);
    updateStamina(player, dt);
  }
  for (const player of game.teams.red) {
    if (player.role === 'GK') updateGoalkeeper(player, TEAMS.red, game.ball, dt);
    else updateOutfieldAI(player, TEAMS.red, game.teams, game.ball, dt, false);
    updateStamina(player, dt);
  }

  game.ball.update(dt);

  // A loose ball tapped by a sprinting player gets a nudge, so tackles work.
  for (const player of [...game.teams.blue, ...game.teams.red]) {
    const d = Math.hypot(player.x - game.ball.x, player.y - game.ball.y);
    if (d < 22 && game.ball.speed() < 200 && player.kickCooldown <= 0) {
      game.ball.lastTouch = player.team;
    }
  }

  const scorer = game.ball.crossedGoalLine();
  if (scorer) scoreGoal(scorer);
}

// --- Drawing -------------------------------------------------------------
function drawScoreboard() {
  const panelW = 420;
  const panelH = 64;
  const px = (WIDTH - panelW) / 2;
  const py = 12;
  ctx.fillStyle = 'rgba(8, 20, 14, 0.88)';
  ctx.fillRect(px, py, panelW, panelH);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, py, panelW, panelH);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Blue chip, score, clock, score, red chip.
  ctx.fillStyle = TEAMS.blue.kit;
  ctx.fillRect(px + 14, py + 18, 46, 28);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('BLU', px + 37, py + 33);
  ctx.fillStyle = TEAMS.red.kit;
  ctx.fillRect(px + panelW - 60, py + 18, 46, 28);
  ctx.fillStyle = '#fff';
  ctx.fillText('RED', px + panelW - 37, py + 33);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(
    `${game.score.blue}  –  ${game.score.red}`,
    WIDTH / 2,
    py + 26,
  );
  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText(formatClock(game.clock), WIDTH / 2, py + 52);
  // Team names above the goals, so each end reads at a glance.
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('HARBOR BLUES →', 16, 30);
  ctx.textAlign = 'right';
  ctx.fillText('← SUNSET REDS', WIDTH - 16, 30);
}

function drawStaminaBar() {
  const player = controlledPlayer(game.teams);
  const bw = 220;
  const bx = 16;
  const by = HEIGHT - 52;
  ctx.fillStyle = 'rgba(8, 20, 14, 0.85)';
  ctx.fillRect(bx - 8, by - 20, bw + 16, 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`YOU · BLUES #${player.number}   STAMINA`, bx, by - 10);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(bx, by, bw, 10);
  ctx.fillStyle = player.stamina < 25 ? '#f59e0b' : '#4ade80';
  ctx.fillRect(bx, by, bw * (player.stamina / 100), 10);
}

function drawHints() {
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    'WASD / arrows move · Shift sprint · X pass · Space shoot · Click shoot at cursor · Tab switch player · M mute · P pause',
    WIDTH / 2,
    HEIGHT - 22,
  );
}

function drawBanner(text, subtext) {
  ctx.fillStyle = 'rgba(8, 20, 14, 0.72)';
  ctx.fillRect(0, HEIGHT / 2 - 86, WIDTH, 172);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(text, WIDTH / 2, HEIGHT / 2 - 24);
  if (subtext) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '22px sans-serif';
    ctx.fillText(subtext, WIDTH / 2, HEIGHT / 2 + 34);
  }
}

function drawTitle() {
  ctx.fillStyle = 'rgba(8, 20, 14, 0.66)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 72px sans-serif';
  ctx.fillText('HARBOR KICK', WIDTH / 2, 210);
  ctx.fillStyle = '#ffffff';
  ctx.font = '24px sans-serif';
  ctx.fillText('Harbor Blues vs Sunset Reds — five-a-side, ninety seconds, first to three.', WIDTH / 2, 268);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('Move with WASD or arrows. Shift sprints (watch stamina).', WIDTH / 2, 330);
  ctx.fillText('X passes to a mate, Space shoots at goal, a mouse click shoots at the cursor.', WIDTH / 2, 358);
  ctx.fillText('Tab switches to the Blue nearest the ball. P pauses, M mutes, R restarts.', WIDTH / 2, 386);
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 26px sans-serif';
  const blink = Math.floor(game.time * 2) % 2 === 0;
  if (blink) ctx.fillText('Press Enter or click to kick off', WIDTH / 2, 452);
}

function drawEnd() {
  ctx.fillStyle = 'rgba(8, 20, 14, 0.72)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 60px sans-serif';
  ctx.fillText('FULL TIME', WIDTH / 2, 240);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText(
    `Harbor Blues ${game.score.blue} – ${game.score.red} Sunset Reds`,
    WIDTH / 2,
    316,
  );
  ctx.font = '24px sans-serif';
  ctx.fillText(game.message, WIDTH / 2, 372);
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('Press R to play again', WIDTH / 2, 440);
}

function draw() {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  drawStands(ctx, WIDTH, HEIGHT, game.excitement, game.time);
  drawPitch(ctx);
  drawGoals(ctx);
  for (const player of [...game.teams.blue, ...game.teams.red]) {
    drawPlayer(ctx, player);
  }
  game.ball.draw(ctx);
  drawScoreboard();
  drawStaminaBar();
  drawHints();
  if (game.phase === 'title') drawTitle();
  if (game.phase === 'goal') {
    drawBanner('GOAL!', `${TEAMS[game.goalScorer].name} — ${game.score.blue} : ${game.score.red}`);
  }
  if (game.phase === 'end') drawEnd();
  if (game.paused && game.phase === 'play') {
    drawBanner('PAUSED', 'Press P to resume');
  }
}

// --- Screenshot setups ---------------------------------------------------
// Fixed, readable states for the entry images: the cover shows the pitch,
// both goals, both teams, the ball, the scoreboard and the clock in one frame.
function applyShotSetup() {
  if (shotMode === 'start') {
    resetPositions('blue');
    game.phase = 'title';
    game.time = 0.4;
    return;
  }
  if (shotMode === 'play') {
    resetPositions('blue');
    game.phase = 'play';
    game.score = { blue: 1, red: 0 };
    game.clock = 47;
    game.time = 12;
    // A live moment: the Blues #9 has the ball just past halfway, Reds close in.
    const blue9 = game.teams.blue[3];
    blue9.x = 760;
    blue9.y = 340;
    game.ball.x = 778;
    game.ball.y = 352;
    game.ball.vx = 240;
    game.ball.vy = 60;
    game.ball.lastTouch = 'blue';
    const red11 = game.teams.red[3];
    red11.x = 820;
    red11.y = 330;
    const red5 = game.teams.red[4];
    red5.x = 700;
    red5.y = 430;
    game.teams.blue[2].x = 640;
    game.teams.blue[2].y = 250;
    game.teams.blue[4].x = 700;
    game.teams.blue[4].y = 500;
    game.teams.red[2].x = 880;
    game.teams.red[2].y = 260;
    return;
  }
  if (shotMode === 'goal') {
    resetPositions('blue');
    game.phase = 'goal';
    game.score = { blue: 2, red: 1 };
    game.clock = 72;
    game.goalScorer = 'blue';
    game.goalTimer = 2.0;
    game.excitement = 1;
    game.time = 30;
    game.ball.x = PITCH.x + PITCH.w + 22;
    game.ball.y = PITCH_CENTER.y - 20;
    game.ball.vx = 0;
    game.ball.vy = 0;
    game.teams.blue[3].x = PITCH.x + PITCH.w - 180;
    game.teams.blue[3].y = PITCH_CENTER.y - 60;
    return;
  }
  if (shotMode === 'end') {
    resetPositions('blue');
    game.phase = 'end';
    game.score = { blue: 3, red: 2 };
    game.clock = 0;
    game.message = 'Harbor Blues take it!';
    game.time = 5;
    return;
  }
}

// --- Main loop -----------------------------------------------------------
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = WIDTH * dpr;
  canvas.height = HEIGHT * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// Debug handle for automated play-testing (read-only state inspection).
window.__harborKick = game;

if (shotMode) {
  applyShotSetup();
  // Frozen for the screenshot: render the fixed state, never advance it.
  draw();
} else {
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (input.wasPressed('Enter') && game.phase === 'title') startMatch();
    if (input.wasPressed('KeyR') && (game.phase === 'end' || game.phase === 'play')) {
      startMatch();
    }
    if (input.wasPressed('KeyP') && game.phase === 'play') game.paused = !game.paused;
    if (input.wasPressed('KeyM')) sound.toggleMute();
    if (input.wasPressed('Enter') && game.phase === 'end') startMatch();
    if (input.mouse.clicked && game.phase === 'title') {
      input.consumeClick();
      startMatch();
    }
    update(dt);
    draw();
    input.endFrame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
