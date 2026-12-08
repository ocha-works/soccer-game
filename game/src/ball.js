// The ball: position, velocity, a little height when a shot rises, and the
// goal-line checks. Physics only; drawing lives here too, since the ball's
// shadow and spin are part of how it reads at speed.

import { PITCH, PITCH_CENTER } from './pitch.js';

export class Ball {
  constructor() {
    this.reset();
  }

  reset() {
    this.x = PITCH_CENTER.x;
    this.y = PITCH_CENTER.y;
    this.vx = 0;
    this.vy = 0;
    this.z = 0; // height above the grass, for rising shots
    this.vz = 0;
    this.spin = 0;
    this.lastTouch = null; // 'blue' | 'red' | null
    this.radius = 9;
  }

  // A kick from (fromX, fromY) toward (toX, toY): speed in px/s, lift 0..1
  // raises the ball off the grass so a shot visibly rises.
  kick(fromX, fromY, toX, toY, speed, lift, team) {
    const dx = toX - fromX;
    const dy = toY - fromY;
    const len = Math.hypot(dx, dy) || 1;
    this.vx = (dx / len) * speed;
    this.vy = (dy / len) * speed;
    this.vz = lift * 260;
    if (this.z === 0 && lift > 0) this.z = 2;
    this.lastTouch = team;
  }

  // A pass: a flatter, softer kick that arrives where the receiver is going.
  passTo(fromX, fromY, toX, toY, team) {
    const dist = Math.hypot(toX - fromX, toY - fromY);
    this.kick(fromX, fromY, toX, toY, Math.min(560, 240 + dist * 0.9), 0.12, team);
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // Rolling friction on the grass.
    const drag = Math.exp(-1.15 * dt);
    this.vx *= drag;
    this.vy *= drag;
    // Height: gravity pulls a rising ball back down.
    if (this.z > 0 || this.vz !== 0) {
      this.z += this.vz * dt;
      this.vz -= 640 * dt;
      if (this.z <= 0) {
        this.z = 0;
        this.vz = 0;
      }
    }
    this.spin += Math.hypot(this.vx, this.vy) * dt * 0.06;
    if (Math.hypot(this.vx, this.vy) < 8) {
      this.vx = 0;
      this.vy = 0;
    }
    this.bounceOffWalls();
  }

  bounceOffWalls() {
    const { x, y, w, h, goalDepth } = PITCH;
    const top = y + this.radius;
    const bottom = y + h - this.radius;
    if (this.y < top) {
      this.y = top;
      this.vy = Math.abs(this.vy) * 0.55;
    }
    if (this.y > bottom) {
      this.y = bottom;
      this.vy = -Math.abs(this.vy) * 0.55;
    }
    // Side walls, except inside the goal mouths where the ball may enter.
    const inMouth =
      this.y > PITCH_CENTER.y - PITCH.goalHalf && this.y < PITCH_CENTER.y + PITCH.goalHalf;
    const leftWall = x + this.radius;
    const rightWall = x + w - this.radius;
    if (!inMouth) {
      if (this.x < leftWall) {
        this.x = leftWall;
        this.vx = Math.abs(this.vx) * 0.55;
      }
      if (this.x > rightWall) {
        this.x = rightWall;
        this.vx = -Math.abs(this.vx) * 0.55;
      }
    } else {
      // Inside a goal mouth the ball can travel into the net, then stops.
      if (this.x < x - goalDepth + this.radius) {
        this.x = x - goalDepth + this.radius;
        this.vx = 0;
      }
      if (this.x > x + w + goalDepth - this.radius) {
        this.x = x + w + goalDepth - this.radius;
        this.vx = 0;
      }
    }
  }

  // Which goal, if any, the ball has fully crossed: 'blue' scores in the
  // right-hand goal, 'red' in the left-hand one.
  crossedGoalLine() {
    const { x, w } = PITCH;
    const inMouth =
      this.y > PITCH_CENTER.y - PITCH.goalHalf + 4 &&
      this.y < PITCH_CENTER.y + PITCH.goalHalf - 4;
    if (!inMouth) return null;
    if (this.x < x - 2) return 'red';
    if (this.x > x + w + 2) return 'blue';
    return null;
  }

  speed() {
    return Math.hypot(this.vx, this.vy);
  }

  draw(ctx) {
    // Shadow stays on the grass and shrinks as the ball rises.
    const shadowScale = Math.max(0.45, 1 - this.z / 260);
    ctx.fillStyle = `rgba(0,0,0,${0.32 * shadowScale})`;
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + 6, this.radius * shadowScale, this.radius * 0.45 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    // The ball itself: white with a dark pentagon patch that spins, plus a
    // motion trail so it still reads at speed.
    const trail = Math.min(1, this.speed() / 700);
    if (trail > 0.15) {
      ctx.strokeStyle = `rgba(255,255,255,${0.5 * trail})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(this.x - this.vx * 0.045, this.y - this.vy * 0.045 - this.z);
      ctx.lineTo(this.x, this.y - this.z);
      ctx.stroke();
    }
    const by = this.y - this.z;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(this.x, by, this.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1c1c1c';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#1c1c1c';
    ctx.save();
    ctx.translate(this.x, by);
    ctx.rotate(this.spin);
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const px = Math.cos(a) * 4.4;
      const py = Math.sin(a) * 4.4;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
