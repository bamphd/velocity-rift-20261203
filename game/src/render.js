// Pseudo-3D road renderer: projected segments, canyon walls, cars with distinct silhouettes,
// boost FOV kick, chromatic flash at high combo, speed lines. Pure drawing — no simulation here.
import { ROAD, VIEW } from './config.js';

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }

const PALETTES = [
  { sky: '#1b0f3a', skyLow: '#ff5d3a', sun: '#ffd23d', canyon: '#8a3b2e', canyonMid: '#a5502f', canyonDark: '#5c2418', ground: '#c96f3f', road: '#3a3f4a', roadAlt: '#343943', rumble: '#f5f0e6', rumbleAlt: '#e33b3b', lane: '#ffe83d', grade: 'rgba(255,110,40,0.07)', lamp: '#ffd23d' },
  { sky: '#0d1b3e', skyLow: '#2f7bff', sun: '#ffffff', canyon: '#4a5a7a', canyonMid: '#5d7196', canyonDark: '#2c3750', ground: '#5a6b8a', road: '#2f3542', roadAlt: '#2a2f3a', rumble: '#e8f4ff', rumbleAlt: '#3a86ff', lane: '#ffffff', grade: 'rgba(40,110,255,0.06)', lamp: '#bfe3ff' },
  { sky: '#12002b', skyLow: '#9b5cff', sun: '#ff2e7e', canyon: '#3d1e5c', canyonMid: '#552a7d', canyonDark: '#24103a', ground: '#4a2a6e', road: '#26202e', roadAlt: '#211c28', rumble: '#ff2e7e', rumbleAlt: '#00e5ff', lane: '#00e5ff', grade: 'rgba(255,46,160,0.08)', lamp: '#ff9fd0' },
];

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

export function paletteForLap(lap) { return PALETTES[(lap - 1) % PALETTES.length]; }

function project(p, cameraX, cameraY, cameraZ, cameraDepth, width, height, centerY) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = (p.world.y || 0) - cameraY;
  p.camera.z = (p.world.z || 0) - cameraZ;
  p.screen.scale = cameraDepth / Math.max(1, p.camera.z);
  p.screen.x = Math.round(width / 2 + p.screen.scale * p.camera.x * width / 2);
  p.screen.y = Math.round(centerY - p.screen.scale * p.camera.y * height / 2);
  p.screen.w = Math.round(p.screen.scale * ROAD.roadWidth * width / 2);
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function drawSky(ctx, pal, width, height, horizonY, curveShift) {
  const grad = ctx.createLinearGradient(0, 0, 0, horizonY);
  grad.addColorStop(0, pal.sky);
  grad.addColorStop(1, pal.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, horizonY + 2);
  const sunX = width * 0.5 + 240 - curveShift * 60;
  const sunY = horizonY * 0.42;
  ctx.fillStyle = pal.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 62, 0, Math.PI * 2);
  ctx.fill();
  // Canyon silhouette layers.
  ctx.fillStyle = pal.canyonDark;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  for (let x = 0; x <= width; x += 80) {
    const h = 30 + Math.abs(Math.sin(x * 0.013 + curveShift)) * 70;
    ctx.lineTo(x, horizonY - h);
  }
  ctx.lineTo(width, horizonY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.canyon;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  for (let x = 0; x <= width; x += 110) {
    const h = 12 + Math.abs(Math.cos(x * 0.009 - curveShift * 1.4)) * 42;
    ctx.lineTo(x, horizonY - h);
  }
  ctx.lineTo(width, horizonY);
  ctx.closePath();
  ctx.fill();
}

// Rear-view race car. Silhouettes differ by body width, wing height/width and fin:
// 0 = wide GT (low wide wing), 1 = open-wheel (narrow body, tall wing, center fin),
// 2 = prototype (curved canopy, mid wing, shark fin).
function drawCarShape(ctx, x, y, w, h, colors, silhouette, tilt, isPlayer) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  const widthF = silhouette === 1 ? 0.8 : silhouette === 2 ? 0.92 : 1.0;
  const bodyW = w * widthF;
  const baseY = h * 0.42;
  const roofY = -h * (silhouette === 1 ? 0.34 : silhouette === 2 ? 0.46 : 0.4);
  const wingY = -h * (silhouette === 1 ? 0.62 : silhouette === 2 ? 0.54 : 0.46);
  const wingW = bodyW * (silhouette === 1 ? 0.86 : silhouette === 2 ? 1.0 : 1.12);
  const wheelW = Math.max(2, w * 0.15);
  const wheelH = Math.max(3, h * 0.36);
  const wheelY = baseY - wheelH;

  // Soft ground shadow + underglow (player glows in livery color, rivals faint).
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(0, baseY + h * 0.03, w * 0.58, h * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = isPlayer ? colors.body : 'rgba(0,0,0,0.25)';
  ctx.globalAlpha = isPlayer ? 0.32 : 1;
  ctx.beginPath();
  ctx.ellipse(0, baseY + h * 0.01, w * 0.5, h * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Rear wheels with hub highlights.
  for (const side of [-1, 1]) {
    const wx = side * (bodyW / 2) - wheelW / 2 + side * wheelW * 0.18;
    ctx.fillStyle = '#0c0c10';
    ctx.beginPath();
    ctx.roundRect(wx, wheelY, wheelW, wheelH, Math.min(4, wheelW * 0.3));
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(wx + wheelW * 0.18, wheelY + wheelH * 0.2, wheelW * 0.22, wheelH * 0.55);
  }

  // Body with vertical shading gradient.
  const grad = ctx.createLinearGradient(0, roofY, 0, baseY);
  grad.addColorStop(0, shade(colors.body, 1.25));
  grad.addColorStop(0.45, colors.body);
  grad.addColorStop(1, shade(colors.body, 0.55));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-bodyW / 2, baseY);
  ctx.lineTo(-bodyW * 0.46, roofY + h * 0.16);
  if (silhouette === 2) {
    ctx.quadraticCurveTo(0, roofY - h * 0.1, bodyW * 0.46, roofY + h * 0.16);
  } else {
    ctx.lineTo(-bodyW * 0.3, roofY);
    ctx.lineTo(bodyW * 0.3, roofY);
    ctx.lineTo(bodyW * 0.46, roofY + h * 0.16);
  }
  ctx.lineTo(bodyW / 2, baseY);
  ctx.closePath();
  ctx.fill();

  // Center stripe.
  ctx.fillStyle = colors.stripe;
  ctx.fillRect(-bodyW * 0.07, roofY + h * 0.06, bodyW * 0.14, baseY - roofY - h * 0.1);

  // Cockpit canopy with glass highlight.
  const canW = bodyW * (silhouette === 1 ? 0.34 : 0.44);
  const canH = h * 0.24;
  const canY = roofY + h * 0.05;
  ctx.fillStyle = colors.trim;
  ctx.beginPath();
  ctx.ellipse(0, canY + canH * 0.5, canW / 2, canH / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,220,255,0.5)';
  ctx.beginPath();
  ctx.ellipse(-canW * 0.14, canY + canH * 0.32, canW * 0.22, canH * 0.2, -0.4, 0, Math.PI * 2);
  ctx.fill();

  // Shark / center fin (silhouettes 1 and 2).
  if (silhouette !== 0) {
    ctx.fillStyle = shade(colors.body, 0.8);
    ctx.beginPath();
    ctx.moveTo(-bodyW * 0.03, canY + canH * 0.4);
    ctx.lineTo(0, wingY + h * 0.1);
    ctx.lineTo(bodyW * 0.03, canY + canH * 0.4);
    ctx.closePath();
    ctx.fill();
  }

  // Rear wing on struts attached to the body, with endplates.
  const strutH = Math.max(2, (roofY + h * 0.12) - wingY);
  ctx.fillStyle = colors.trim;
  ctx.fillRect(-bodyW * 0.2, wingY + h * 0.05, Math.max(2, bodyW * 0.05), strutH);
  ctx.fillRect(bodyW * 0.15, wingY + h * 0.05, Math.max(2, bodyW * 0.05), strutH);
  const wingGrad = ctx.createLinearGradient(0, wingY, 0, wingY + h * 0.1);
  wingGrad.addColorStop(0, shade(colors.trim, 1.7));
  wingGrad.addColorStop(1, colors.trim);
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.roundRect(-wingW / 2, wingY, wingW, Math.max(3, h * 0.09), Math.min(3, h * 0.04));
  ctx.fill();
  ctx.fillStyle = colors.stripe;
  ctx.fillRect(-wingW / 2, wingY + Math.max(3, h * 0.09), Math.max(2, bodyW * 0.04), h * 0.13);
  ctx.fillRect(wingW / 2 - Math.max(2, bodyW * 0.04), wingY + Math.max(3, h * 0.09), Math.max(2, bodyW * 0.04), h * 0.13);

  // Tail light bar + center brake light + exhausts.
  const lightY = baseY - h * 0.2;
  const lightH = Math.max(2, h * 0.07);
  ctx.fillStyle = '#ff2244';
  ctx.beginPath();
  ctx.roundRect(-bodyW * 0.44, lightY, bodyW * 0.3, lightH, lightH / 2);
  ctx.roundRect(bodyW * 0.14, lightY, bodyW * 0.3, lightH, lightH / 2);
  ctx.fill();
  ctx.fillStyle = '#ff8095';
  ctx.fillRect(-bodyW * 0.05, lightY, bodyW * 0.1, lightH);
  ctx.fillStyle = '#15151c';
  ctx.fillRect(-bodyW * 0.3, baseY - h * 0.07, bodyW * 0.6, h * 0.06);
  ctx.fillStyle = '#9aa3b2';
  ctx.beginPath();
  ctx.arc(-bodyW * 0.1, baseY - h * 0.04, Math.max(1.5, h * 0.028), 0, Math.PI * 2);
  ctx.arc(bodyW * 0.1, baseY - h * 0.04, Math.max(1.5, h * 0.028), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

// Boost flames drawn directly (tick-animated, no RNG stream) so stills always read as boosting.
function drawBoostFlames(ctx, x, y, w, h, tick) {
  const flick = 0.75 + Math.abs(Math.sin(tick * 0.9)) * 0.45;
  for (const side of [-0.1, 0.1]) {
    const fx = x + w * side;
    const fy = y + h * 0.38;
    const len = h * 0.85 * flick * (side < 0 ? 1 : 0.85 + Math.abs(Math.cos(tick * 1.1)) * 0.3);
    const grad = ctx.createLinearGradient(0, fy, 0, fy + len);
    grad.addColorStop(0, 'rgba(190,245,255,0.95)');
    grad.addColorStop(0.35, 'rgba(0,200,255,0.8)');
    grad.addColorStop(1, 'rgba(255,90,40,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(fx - w * 0.055, fy);
    ctx.lineTo(fx + w * 0.055, fy);
    ctx.lineTo(fx, fy + len);
    ctx.closePath();
    ctx.fill();
  }
}

function drawSprite(ctx, kind, x, y, scale, pal) {
  if (scale <= 0.02) return;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(x, y, 26 * scale, 5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  if (kind === 'rock') {
    ctx.fillStyle = pal.canyonDark;
    ctx.beginPath();
    ctx.moveTo(x - 30 * scale, y);
    ctx.lineTo(x - 12 * scale, y - 42 * scale);
    ctx.lineTo(x + 14 * scale, y - 34 * scale);
    ctx.lineTo(x + 30 * scale, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = pal.canyonMid;
    ctx.beginPath();
    ctx.moveTo(x - 12 * scale, y - 42 * scale);
    ctx.lineTo(x + 14 * scale, y - 34 * scale);
    ctx.lineTo(x + 6 * scale, y - 12 * scale);
    ctx.lineTo(x - 8 * scale, y - 16 * scale);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#2e7d4f';
    ctx.fillRect(x - 3 * scale, y - 34 * scale, 6 * scale, 34 * scale);
    ctx.fillRect(x - 12 * scale, y - 24 * scale, 5 * scale, 14 * scale);
    ctx.fillRect(x + 7 * scale, y - 28 * scale, 5 * scale, 16 * scale);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x - 3 * scale, y - 34 * scale, 2 * scale, 34 * scale);
  }
}

// Trackside light post: pole + glowing lamp, sized by segment projection.
function drawLightPost(ctx, x, y, w, pal) {
  const postH = w * 0.42;
  if (postH < 6) return;
  ctx.fillStyle = '#14141c';
  ctx.fillRect(x - Math.max(1, w * 0.008), y - postH, Math.max(2, w * 0.016), postH);
  ctx.fillStyle = pal.lamp;
  ctx.beginPath();
  ctx.arc(x, y - postH, Math.max(2, w * 0.03), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.arc(x, y - postH, Math.max(4, w * 0.07), 0, Math.PI * 2);
  ctx.fill();
}

export function renderRace(ctx, state, view, particles, extras) {
  const width = VIEW.width;
  const height = VIEW.height;
  const player = state.player;
  const track = state.track;
  const pal = paletteForLap(player.lap);
  const boosting = state.boostActiveTicks > 0;
  const speedRatio = player.speed / 11500;
  const fovKick = boosting ? 0.16 : 0;
  const cameraDepth = ROAD.cameraDepth * (1 - fovKick);
  const shakeX = extras.shakeX || 0;
  const shakeY = extras.shakeY || 0;

  const baseSegment = track.segmentAt(player.z);
  const basePercent = (player.z % ROAD.segmentLength) / ROAD.segmentLength;
  const playerY = lerp(baseSegment.y1, baseSegment.y2, basePercent);
  const cameraY = playerY + ROAD.cameraHeight;
  const cameraZ = player.z - ROAD.cameraHeight * cameraDepth;

  ctx.save();
  ctx.translate(shakeX, shakeY);

  const horizonY = Math.round(height * 0.24);
  const centerY = Math.round(height * 0.38);
  drawSky(ctx, pal, width, height, horizonY, baseSegment.curve * 0.4);

  // Project segments back to front.
  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  const projected = [];
  for (let n = 0; n < ROAD.drawSegments; n += 1) {
    const seg = track.segments[(baseSegment.index + n) % track.segments.length];
    const looped = seg.index < baseSegment.index;
    const p1 = { world: { y: seg.y1 * 10, z: (seg.index + (looped ? track.segments.length : 0)) * ROAD.segmentLength }, camera: {}, screen: {} };
    const p2 = { world: { y: seg.y2 * 10, z: (seg.index + 1 + (looped ? track.segments.length : 0)) * ROAD.segmentLength }, camera: {}, screen: {} };
    project(p1, player.x * ROAD.roadWidth - x, cameraY, cameraZ, cameraDepth, width, height, centerY);
    project(p2, player.x * ROAD.roadWidth - x - dx, cameraY, cameraZ, cameraDepth, width, height, centerY);
    x += dx;
    dx += seg.curve;
    projected.push({ seg, p1, p2 });
  }

  // Ground with depth shading toward the horizon.
  const groundGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  groundGrad.addColorStop(0, pal.canyonDark);
  groundGrad.addColorStop(0.25, pal.ground);
  groundGrad.addColorStop(1, shade(pal.ground, 0.72));
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  for (let n = projected.length - 1; n >= 0; n -= 1) {
    const { seg, p1, p2 } = projected[n];
    if (p1.camera.z <= cameraDepth || p2.screen.y >= p1.screen.y) continue;
    const r1 = p1.screen.w / 6;
    const r2 = p2.screen.w / 6;
    const roadColor = seg.color === 0 ? pal.road : pal.roadAlt;
    const rumbleColor = seg.color === 0 ? pal.rumble : pal.rumbleAlt;
    // Canyon walls: layered strata strips rising from both road edges.
    const band = Math.floor(seg.index / 3) % 3;
    const wallColor = band === 0 ? pal.canyon : band === 1 ? pal.canyonMid : pal.canyonDark;
    const wallH1 = p1.screen.w * 0.34;
    const wallH2 = p2.screen.w * 0.34;
    const wallOut1 = p1.screen.w * 1.7;
    const wallOut2 = p2.screen.w * 1.7;
    polygon(ctx, p1.screen.x - p1.screen.w - r1, p1.screen.y, p1.screen.x - p1.screen.w - r1 - wallOut1, p1.screen.y - wallH1, p2.screen.x - p2.screen.w - r2 - wallOut2, p2.screen.y - wallH2, p2.screen.x - p2.screen.w - r2, p2.screen.y, wallColor);
    polygon(ctx, p1.screen.x + p1.screen.w + r1, p1.screen.y, p1.screen.x + p1.screen.w + r1 + wallOut1, p1.screen.y - wallH1, p2.screen.x + p2.screen.w + r2 + wallOut2, p2.screen.y - wallH2, p2.screen.x + p2.screen.w + r2, p2.screen.y, wallColor);
    // Strata highlight line along the wall crest.
    if (seg.index % 3 === 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.13)';
      ctx.lineWidth = Math.max(1, p1.screen.w * 0.012);
      ctx.beginPath();
      ctx.moveTo(p1.screen.x - p1.screen.w - r1 - wallOut1, p1.screen.y - wallH1);
      ctx.lineTo(p2.screen.x - p2.screen.w - r2 - wallOut2, p2.screen.y - wallH2);
      ctx.moveTo(p1.screen.x + p1.screen.w + r1 + wallOut1, p1.screen.y - wallH1);
      ctx.lineTo(p2.screen.x + p2.screen.w + r2 + wallOut2, p2.screen.y - wallH2);
      ctx.stroke();
    }
    polygon(ctx, p1.screen.x - p1.screen.w - r1, p1.screen.y, p1.screen.x + p1.screen.w + r1, p1.screen.y, p2.screen.x + p2.screen.w + r2, p2.screen.y, p2.screen.x - p2.screen.w - r2, p2.screen.y, rumbleColor);
    // Light posts every 6 segments on both edges.
    if (seg.index % 6 === 0) {
      drawLightPost(ctx, p1.screen.x - p1.screen.w - r1 * 1.5, p1.screen.y, p1.screen.w, pal);
      drawLightPost(ctx, p1.screen.x + p1.screen.w + r1 * 1.5, p1.screen.y, p1.screen.w, pal);
    }
    polygon(ctx, p1.screen.x - p1.screen.w, p1.screen.y, p1.screen.x + p1.screen.w, p1.screen.y, p2.screen.x + p2.screen.w, p2.screen.y, p2.screen.x - p2.screen.w, p2.screen.y, roadColor);
    if (seg.color === 0) {
      const laneW1 = p1.screen.w / 40;
      const laneW2 = p2.screen.w / 40;
      for (const lanePos of [-0.34, 0.34]) {
        polygon(ctx, p1.screen.x + p1.screen.w * lanePos - laneW1, p1.screen.y, p1.screen.x + p1.screen.w * lanePos + laneW1, p1.screen.y, p2.screen.x + p2.screen.w * lanePos + laneW2, p2.screen.y, p2.screen.x + p2.screen.w * lanePos - laneW2, p2.screen.y, pal.lane);
      }
    }
    // Braking chevrons at the road edge.
    if (seg.braking && seg.chevron !== 0) {
      const cx = p1.screen.x + seg.chevron * (p1.screen.w + r1 * 1.6);
      const s = Math.max(3, p1.screen.w * 0.12);
      ctx.fillStyle = '#ffe83d';
      ctx.beginPath();
      ctx.moveTo(cx, p1.screen.y - s);
      ctx.lineTo(cx + seg.chevron * s, p1.screen.y);
      ctx.lineTo(cx, p1.screen.y + s);
      ctx.lineTo(cx + seg.chevron * s * 0.4, p1.screen.y);
      ctx.closePath();
      ctx.fill();
    }
    // Start/finish checkered line (3 bold rows) + overhead gantry on segment 0.
    if (seg.index === 0 && p1.camera.z > 80) {
      const cells = 12;
      const rows = [];
      for (let r = 0; r <= 3; r += 1) {
        const t = r / 3;
        rows.push({
          x: p1.screen.x + (p2.screen.x - p1.screen.x) * t,
          y: p1.screen.y + (p2.screen.y - p1.screen.y) * t,
          w: p1.screen.w + (p2.screen.w - p1.screen.w) * t,
        });
      }
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < cells; c += 1) {
          const t0 = -1 + (c * 2) / cells;
          const t1 = -1 + ((c + 1) * 2) / cells;
          const dark = (c + r) % 2 === 0;
          polygon(ctx, rows[r].x + rows[r].w * t0, rows[r].y, rows[r].x + rows[r].w * t1, rows[r].y, rows[r + 1].x + rows[r + 1].w * t1, rows[r + 1].y, rows[r + 1].x + rows[r + 1].w * t0, rows[r + 1].y, dark ? '#111111' : '#ffffff');
        }
      }
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, p1.screen.w * 0.012);
      ctx.beginPath();
      ctx.moveTo(rows[0].x - rows[0].w, rows[0].y);
      ctx.lineTo(rows[0].x + rows[0].w, rows[0].y);
      ctx.moveTo(rows[3].x - rows[3].w, rows[3].y);
      ctx.lineTo(rows[3].x + rows[3].w, rows[3].y);
      ctx.stroke();
      const gh = Math.min(p1.screen.w * 0.78, 300);
      const poleW = clamp(p1.screen.w * 0.028, 5, 18);
      const gx0 = p1.screen.x - p1.screen.w - poleW;
      const gw = p1.screen.w * 2 + poleW * 2;
      ctx.fillStyle = '#14141c';
      ctx.fillRect(gx0, p1.screen.y - gh, poleW, gh);
      ctx.fillRect(p1.screen.x + p1.screen.w, p1.screen.y - gh, poleW, gh);
      const bannerH = Math.max(10, gh * 0.2);
      ctx.fillStyle = '#ff2e7e';
      ctx.fillRect(gx0, p1.screen.y - gh, gw, bannerH);
      const stripH = Math.max(4, bannerH * 0.32);
      for (let c = 0; c < 24; c += 1) {
        ctx.fillStyle = c % 2 === 0 ? '#111111' : '#ffffff';
        ctx.fillRect(gx0 + (gw * c) / 24, p1.screen.y - gh + bannerH, gw / 24, stripH);
      }
      if (gh > 40) {
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold ' + clamp(Math.round(bannerH * 0.72), 11, 40) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('RIFT CANYON', p1.screen.x, p1.screen.y - gh + bannerH * 0.74);
      }
    }
    // Shield pickup marker.
    let dzShield = state.shieldPickupZ - (seg.index * ROAD.segmentLength);
    if (!state.shieldTaken && Math.abs(dzShield) < ROAD.segmentLength) {
      const sx = p1.screen.x + p1.screen.w * 0.5;
      const sy = p1.screen.y - p1.screen.w * 0.18;
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(4, p1.screen.w * 0.06), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold ' + Math.max(6, Math.round(p1.screen.w * 0.07)) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('S', sx, sy + Math.max(3, p1.screen.w * 0.025));
    }
    for (const sprite of seg.sprites) {
      const sx = p1.screen.x + sprite.offset * p1.screen.w;
      drawSprite(ctx, sprite.kind, sx, p1.screen.y, p1.screen.scale * sprite.scale * 900, pal);
    }
  }

  // Rival cars, far to near.
  const drawList = [];
  for (const r of state.racers) {
    if (r.isPlayer) continue;
    let dz = r.z - player.z;
    if (dz < -track.trackLength / 2) dz += track.trackLength;
    if (dz > track.trackLength / 2) dz -= track.trackLength;
    if (dz < 80 || dz > ROAD.segmentLength * ROAD.drawSegments) continue;
    drawList.push({ racer: r, dz });
  }
  drawList.sort((a, b) => b.dz - a.dz);
  for (const item of drawList) {
    const r = item.racer;
    const seg = track.segmentAt(r.z);
    const percent = (r.z % ROAD.segmentLength) / ROAD.segmentLength;
    const ry = lerp(seg.y1, seg.y2, percent) * 10;
    const p = { world: { y: ry, z: 0 }, camera: {}, screen: {} };
    const camZ = item.dz + ROAD.cameraHeight * cameraDepth;
    p.camera.z = camZ;
    p.screen.scale = cameraDepth / Math.max(1, camZ);
    p.screen.x = Math.round(width / 2 + p.screen.scale * (r.x - player.x) * ROAD.roadWidth * width / 2);
    p.screen.y = Math.round(centerY - p.screen.scale * (ry - cameraY) * height / 2);
    const carW = Math.min(320, p.screen.scale * ROAD.roadWidth * width * 0.115);
    const carH = carW * 0.52;
    if (carW < 4) continue;
    drawCarShape(ctx, p.screen.x, p.screen.y, carW, carH, r.colors, r.silhouette, clamp(r.steerVisual * 0.08, -0.1, 0.1), false);
  }

  // Player car.
  const playerScreenY = height * 0.82 + (extras.bounce || 0);
  const playerScreenX = width / 2 + clamp(player.x, -1, 1) * 30;
  const carW = width * 0.21;
  const carH = carW * 0.52;
  if (boosting) {
    ctx.fillStyle = 'rgba(0,229,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(playerScreenX, playerScreenY + carH * 0.45, carW * 0.4, carH * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    drawBoostFlames(ctx, playerScreenX, playerScreenY, carW, carH, state.tick);
  }
  drawCarShape(ctx, playerScreenX, playerScreenY, carW, carH, player.colors, player.silhouette, clamp((player.steerVisual || 0) * 0.09, -0.12, 0.12), true);
  if (boosting) drawBoostFlames(ctx, playerScreenX, playerScreenY, carW, carH, state.tick + 3);
  extras.playerScreen = { x: playerScreenX, y: playerScreenY, w: carW, h: carH };

  if (particles) particles.draw(ctx);

  // Speed lines: speed must read in a still frame. Denser and longer when boosting.
  if (speedRatio > 0.45) {
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.14 + speedRatio * 0.28).toFixed(3) + ')';
    ctx.lineWidth = boosting ? 3 : 2;
    const lines = Math.min(36, Math.floor(8 + speedRatio * 20));
    for (let i = 0; i < lines; i += 1) {
      const angle = (i / lines) * Math.PI * 2 + state.tick * 0.02;
      const r0 = width * 0.3;
      const r1 = r0 + 40 + speedRatio * 130;
      ctx.beginPath();
      ctx.moveTo(width / 2 + Math.cos(angle) * r0, height / 2 + Math.sin(angle) * r0 * 0.6);
      ctx.lineTo(width / 2 + Math.cos(angle) * r1, height / 2 + Math.sin(angle) * r1 * 0.6);
      ctx.stroke();
    }
  }

  // Chromatic flash at high combo.
  if (state.comboMultiplier >= 4) {
    const a = 0.08 + Math.sin(state.tick * 0.3) * 0.04;
    ctx.fillStyle = 'rgba(255,46,126,' + a.toFixed(3) + ')';
    ctx.fillRect(0, 0, 6, height);
    ctx.fillStyle = 'rgba(0,229,255,' + a.toFixed(3) + ')';
    ctx.fillRect(width - 6, 0, 6, height);
  }

  // Per-lap color grade tint + vignette (stronger while boosting).
  ctx.fillStyle = pal.grade;
  ctx.fillRect(0, 0, width, height);
  const vig = ctx.createRadialGradient(width / 2, height / 2, height * 0.45, width / 2, height / 2, height * 0.95);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, boosting ? 'rgba(0,0,0,0.46)' : 'rgba(0,0,0,0.38)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  ctx.restore();
}
