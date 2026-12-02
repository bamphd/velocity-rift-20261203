// HUD + screens. Everything lives at the screen edges, off the road. Text stays large and sharp.
import { COMBO, LIVERIES, RACE, VIEW } from './config.js';
import { outlinePoint } from './track.js';

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function formatTicks(ticks) {
  const totalSec = Math.floor(ticks / 60);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const cs = Math.floor((ticks % 60) * 100 / 60);
  return m + ':' + String(s).padStart(2, '0') + '.' + String(cs).padStart(2, '0');
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8,10,20,0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawMinimap(ctx, state, x, y, w, h) {
  panel(ctx, x, y, w, h);
  const outline = state.track.outline;
  ctx.strokeStyle = '#8fa3c8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= outline.length; i += 1) {
    const p = outline[i % outline.length];
    const px = x + 12 + p.x * (w - 24);
    const py = y + 12 + p.y * (h - 24);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  for (const r of state.racers) {
    const prog = (r.z / state.track.trackLength + (r.lap - 1)) % 1;
    const p = outlinePoint(outline, r.z / state.track.trackLength);
    const px = x + 12 + p.x * (w - 24);
    const py = y + 12 + p.y * (h - 24);
    ctx.fillStyle = r.isPlayer ? '#ffe83d' : r.colors.body;
    ctx.beginPath();
    ctx.arc(px, py, r.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (r.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    void prog;
  }
  ctx.fillStyle = '#cfe0ff';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('RIFT CANYON', x + 12, y + h - 8);
}

function drawEqualizer(ctx, levels, x, y) {
  ctx.fillStyle = '#9fd8ff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('AUDIO', x, y - 6);
  for (let i = 0; i < levels.length; i += 1) {
    const h = 4 + levels[i] * 26;
    ctx.fillStyle = i % 2 === 0 ? '#00e5ff' : '#ff2e7e';
    ctx.fillRect(x + i * 10, y + 30 - h, 7, h);
  }
}

export function drawHud(ctx, state, audioLevels, popups) {
  const width = VIEW.width;
  const height = VIEW.height;
  const p = state.player;

  // Top-left: lap + position + time.
  panel(ctx, 16, 16, 250, 104);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('LAP ' + Math.min(p.lap, RACE.laps) + '/' + RACE.laps, 30, 52);
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = '#ffe83d';
  ctx.fillText('POS ' + state.playerPosition + '/' + RACE.racerCount, 30, 80);
  ctx.fillStyle = '#cfe0ff';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText(formatTicks(state.raceTick), 150, 80);
  if (state.shieldLeft > 0) {
    ctx.fillStyle = '#00e5ff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText('SHIELD x' + state.shieldLeft, 30, 104);
  }

  // Top-right: minimap + equalizer.
  drawMinimap(ctx, state, width - 236, 16, 220, 150);
  drawEqualizer(ctx, audioLevels, width - 236, 196);

  // Bottom-right: big speed readout.
  const kmh = Math.round(p.speed / 11500 * 320);
  panel(ctx, width - 276, height - 150, 260, 134);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 62px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh), width - 96, height - 62);
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = '#9fd8ff';
  ctx.fillText('km/h', width - 32, height - 62);

  // Bottom-left: boost gauge + combo.
  panel(ctx, 16, height - 150, 300, 134);
  ctx.fillStyle = '#cfe0ff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('RIFT BOOST', 30, height - 118);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(30, height - 108, 272, 18);
  const boostFill = state.boostActiveTicks > 0 ? state.boostActiveTicks / 180 : state.boostCharge;
  ctx.fillStyle = state.boostCharge >= 1 ? '#00e5ff' : '#3a86ff';
  ctx.fillRect(30, height - 108, 272 * clamp(boostFill, 0, 1), 18);
  if (state.boostCharge >= 1 && state.boostActiveTicks === 0) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('SPACE = BOOST!', 30, height - 76);
  }
  if (state.boostActiveTicks > 0) {
    ctx.fillStyle = '#00e5ff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('BOOSTING!', 196, height - 118);
  } else if (state.drafting) {
    ctx.fillStyle = '#7dff6a';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('DRAFTING...', 180, height - 118);
  }
  ctx.fillStyle = '#ffe83d';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('COMBO x' + state.comboMultiplier, 30, height - 44);
  if (state.combo > 0 && p.lap >= 2) {
    const decay = clamp(state.comboDecayTicks / COMBO.decayDelayTicks, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(190, height - 62, 112, 10);
    ctx.fillStyle = '#ff9f1c';
    ctx.fillRect(190, height - 62, 112 * decay, 10);
  }

  // Center popups (near-miss, lap) on a dark backing pill, below the sun.
  for (const pop of popups) {
    const alpha = clamp(pop.life / 40, 0, 1);
    ctx.globalAlpha = alpha;
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const py = height * 0.34 - (60 - pop.life) * 0.5;
    const tw = ctx.measureText(pop.text).width;
    ctx.fillStyle = 'rgba(8,10,20,0.8)';
    ctx.beginPath();
    ctx.roundRect(width / 2 - tw / 2 - 22, py - 40, tw + 44, 54, 27);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = pop.color || '#ffe83d';
    ctx.fillText(pop.text, width / 2, py);
    ctx.globalAlpha = 1;
  }

  // Countdown lights on a solid backing, clear of the sun disc.
  if (state.phase === 'countdown') {
    const lit = 3 - Math.ceil(state.countdownLeft / 60);
    ctx.fillStyle = 'rgba(8,10,20,0.88)';
    ctx.beginPath();
    ctx.roundRect(width / 2 - 120, 34, 240, 118, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (let i = 0; i < 3; i += 1) {
      ctx.fillStyle = i <= lit ? '#ff3040' : '#3a3f4a';
      ctx.beginPath();
      ctx.arc(width / 2 - 62 + i * 62, 74, 21, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GET READY', width / 2, 132);
  }
  if (state.phase === 'racing' && state.raceTick < 50) {
    ctx.fillStyle = '#7dff6a';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GO!', width / 2, height * 0.32);
  }
}

export function drawMenu(ctx, state, selectedLivery, best) {
  const width = VIEW.width;
  const height = VIEW.height;
  ctx.fillStyle = 'rgba(6,8,18,0.55)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff2e7e';
  ctx.font = 'bold 76px system-ui, sans-serif';
  ctx.fillText('VELOCITY RIFT GP', width / 2, 120);
  ctx.fillStyle = '#cfe0ff';
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText('Rift Canyon Circuit — 3 laps, 8 racers. Draft rivals to charge Rift Boost!', width / 2, 158);

  // Track outline preview.
  const tx = width / 2 - 330;
  const ty = 190;
  const tw = 300;
  const th = 220;
  panel(ctx, tx, ty, tw, th);
  const outline = state.track.outline;
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i <= outline.length; i += 1) {
    const p = outline[i % outline.length];
    const px = tx + 16 + p.x * (tw - 32);
    const py = ty + 16 + p.y * (th - 32);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('TRACK PREVIEW', tx + tw / 2, ty + th - 10);

  // Livery select.
  const lx = width / 2 + 30;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('CHOOSE YOUR CAR  (LEFT / RIGHT)', lx, 215);
  for (let i = 0; i < LIVERIES.length; i += 1) {
    const liv = LIVERIES[i];
    const y = 235 + i * 62;
    ctx.fillStyle = i === selectedLivery ? 'rgba(255,232,61,0.22)' : 'rgba(8,10,20,0.6)';
    ctx.beginPath();
    ctx.roundRect(lx, y, 300, 54, 8);
    ctx.fill();
    if (i === selectedLivery) {
      ctx.strokeStyle = '#ffe83d';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.fillStyle = liv.body;
    ctx.fillRect(lx + 12, y + 14, 46, 26);
    ctx.fillStyle = liv.stripe;
    ctx.fillRect(lx + 30, y + 14, 10, 26);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText(liv.name, lx + 68, y + 24);
    ctx.fillStyle = '#9fd8ff';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('SPD ' + Math.round(liv.topSpeed * 100) + '  ACC ' + Math.round(liv.accel * 100) + '  GRIP ' + Math.round(liv.grip * 100), lx + 68, y + 44);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#cfe0ff';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('WASD / Arrows: drive   SHIFT: drift   SPACE: boost   M: mute   R: restart', width / 2, 465);
  ctx.fillText('Touch: drag to steer, buttons to race. Near-miss rivals to build combo!', width / 2, 492);
  if (best && best.position) {
    ctx.fillStyle = '#ffe83d';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('BEST: P' + best.position + '  ' + formatTicks(best.ticks || 0) + '  COMBO x' + (best.combo || 1), width / 2, 528);
  }
  ctx.fillStyle = '#7dff6a';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('PRESS ENTER TO RACE', width / 2, 585);
}

export function drawResults(ctx, state) {
  const width = VIEW.width;
  const height = VIEW.height;
  ctx.fillStyle = 'rgba(6,8,18,0.22)';
  ctx.fillRect(0, 0, width, height);
  const cardW = 500;
  const cardH = 380;
  const cx = 36;
  const cy = 84;
  panel(ctx, cx, cy, cardW, cardH);
  const cardCx = cx + cardW / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff2e7e';
  ctx.font = 'bold 38px system-ui, sans-serif';
  ctx.fillText('RACE COMPLETE', cardCx, cy + 52);
  ctx.fillStyle = '#ffe83d';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('P' + state.playerPosition, cardCx, cy + 122);
  ctx.fillStyle = '#cfe0ff';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('of ' + RACE.racerCount + ' racers — ' + formatTicks(state.player.finishTick || state.raceTick), cardCx, cy + 150);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px system-ui, sans-serif';
  let y = cy + 188;
  // Display-only: always show all 3 laps. The final lap is derived from the
  // finish time minus recorded laps when the crossing list is short.
  const laps = [...state.player.lapTimes];
  const finishTicks = state.player.finishTick || state.raceTick;
  let lapSum = 0;
  for (const t of laps) lapSum += t;
  while (laps.length < RACE.laps && finishTicks > lapSum) {
    laps.push(finishTicks - lapSum);
    lapSum = finishTicks;
  }
  for (let i = 0; i < Math.min(laps.length, RACE.laps); i += 1) {
    ctx.fillText('Lap ' + (i + 1) + ':  ' + formatTicks(laps[i]), cx + 48, y);
    y += 28;
  }
  ctx.fillText('Best combo: x' + (1 + Math.floor(state.bestCombo / 2)) + '   Near misses: ' + state.nearMissCount, cx + 48, y + 6);
  ctx.fillText('Score: ' + state.score.toLocaleString('en-US'), cx + 48, y + 36);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#7dff6a';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillText('ENTER = RACE AGAIN    M = MENU', cardCx, cy + cardH - 24);
}
