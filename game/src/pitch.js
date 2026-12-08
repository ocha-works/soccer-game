// Pitch drawing: the striped grass, the marked areas, the two goals and the
// stands with the crowd. Pure drawing, no game state lives here.

export const PITCH = {
  x: 90,
  y: 104,
  w: 1100,
  h: 540,
  goalDepth: 34,
  goalHalf: 82,
};

export const PITCH_CENTER = {
  x: PITCH.x + PITCH.w / 2,
  y: PITCH.y + PITCH.h / 2,
};

// The mouth of each goal: [topY, bottomY] on the goal line.
export function goalMouth(side) {
  const cy = PITCH_CENTER.y;
  return { top: cy - PITCH.goalHalf, bottom: cy + PITCH.goalHalf, side };
}

export function drawStands(ctx, width, height, excitement, time) {
  // Two stands, top and bottom, as dark boards dotted with crowd specks.
  // `excitement` (0..1) makes the specks bounce after a goal. The specks
  // are scattered with a multiplicative hash so they read as a crowd,
  // not as rows or diagonals.
  const hash = (n) => {
    let h = (n * 2654435761) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  };
  const stands = [
    { y: 8, h: 84 },
    { y: height - 92, h: 84 },
  ];
  for (const stand of stands) {
    ctx.fillStyle = '#12291d';
    ctx.fillRect(0, stand.y, width, stand.h);
    ctx.fillStyle = '#1d3a2a';
    ctx.fillRect(0, stand.y + stand.h - 6, width, 6);
    for (let i = 0; i < 260; i++) {
      const sx = 14 + hash(i) * 1252;
      const baseY = stand.y + 12 + hash(i + 1000) * (stand.h - 26);
      const bounce = excitement * Math.abs(Math.sin(time * 9 + i * 1.7)) * 7;
      const hue = Math.floor(hash(i + 2000) * 360);
      ctx.fillStyle = `hsl(${hue} 55% ${52 + (i % 3) * 8}%)`;
      ctx.fillRect(sx, baseY - bounce, 5, 5);
    }
  }
}

export function drawPitch(ctx) {
  const { x, y, w, h } = PITCH;
  const cx = PITCH_CENTER.x;
  const cy = PITCH_CENTER.y;

  // Grass with alternating mowing stripes.
  const stripes = 10;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e4f' : '#2a8f47';
    ctx.fillRect(x + (w / stripes) * i, y, w / stripes + 1, h);
  }

  // Outer boundary.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);

  // Halfway line and centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(cx, y);
  ctx.lineTo(cx, y + h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();

  // Penalty areas, six-yard boxes and penalty spots, both ends.
  for (const side of ['left', 'right']) {
    const dir = side === 'left' ? 1 : -1;
    const gx = side === 'left' ? x : x + w;
    const boxW = 150;
    const boxH = 300;
    ctx.strokeRect(
      dir === 1 ? gx : gx - boxW,
      cy - boxH / 2,
      boxW,
      boxH,
    );
    const smallW = 62;
    const smallH = 170;
    ctx.strokeRect(
      dir === 1 ? gx : gx - smallW,
      cy - smallH / 2,
      smallW,
      smallH,
    );
    // Penalty spot and arc.
    ctx.beginPath();
    ctx.arc(gx + dir * 108, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(
      gx + dir * 108,
      cy,
      72,
      dir === 1 ? -Math.PI / 3.1 : Math.PI - Math.PI / 3.1,
      dir === 1 ? Math.PI / 3.1 : Math.PI + Math.PI / 3.1,
    );
    ctx.stroke();
    // Corner arcs.
    for (const cy2 of [y, y + h]) {
      ctx.beginPath();
      ctx.arc(gx, cy2, 16, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

export function drawGoals(ctx) {
  const { x, w, goalDepth, goalHalf } = PITCH;
  const cy = PITCH_CENTER.y;
  for (const side of ['left', 'right']) {
    const gx = side === 'left' ? x : x + w;
    const dir = side === 'left' ? -1 : 1;
    // Net box behind the line.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(
      dir === -1 ? gx - goalDepth : gx,
      cy - goalHalf,
      goalDepth,
      goalHalf * 2,
    );
    // Net mesh.
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const ny = cy - goalHalf + (goalHalf * 2 * i) / 4;
      ctx.beginPath();
      ctx.moveTo(gx, ny);
      ctx.lineTo(gx + dir * goalDepth, ny);
      ctx.stroke();
    }
    for (let i = 0; i <= 3; i++) {
      const nx = gx + dir * (goalDepth * i) / 3;
      ctx.beginPath();
      ctx.moveTo(nx, cy - goalHalf);
      ctx.lineTo(nx, cy + goalHalf);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(gx, cy - goalHalf);
    ctx.lineTo(gx + dir * goalDepth, cy - goalHalf);
    ctx.lineTo(gx + dir * goalDepth, cy + goalHalf);
    ctx.lineTo(gx, cy + goalHalf);
    ctx.stroke();
  }
}
