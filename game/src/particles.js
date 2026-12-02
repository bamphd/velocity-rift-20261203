// Pooled particles with a hard budget. Spawn rate halves automatically when frame time spikes.
// Effects randomness comes from the effects stream only, consumed in simulation order.
import { PARTICLES } from './config.js';

export function createParticles() {
  const pool = [];
  for (let i = 0; i < PARTICLES.budget; i += 1) {
    pool.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, kind: 'smoke', hue: 0 });
  }
  let cursor = 0;
  let qualityScale = 1;
  let frameEma = 16;

  function spawn(kind, x, y, vx, vy, life, size, hue) {
    if (qualityScale < 1 && (cursor & 1) === 0) return;
    const p = pool[cursor];
    cursor = (cursor + 1) % pool.length;
    p.active = true;
    p.kind = kind;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.life = life; p.maxLife = life; p.size = size; p.hue = hue;
  }

  return {
    noteFrameTime(ms) {
      frameEma = frameEma * 0.9 + ms * 0.1;
      qualityScale = frameEma > 22 ? 0.5 : 1;
    },
    quality() { return qualityScale; },
    emitDriftSmoke(x, y, rng) {
      spawn('smoke', x + rng.range(-8, 8), y, rng.range(-30, 30), rng.range(-50, -10), PARTICLES.smokeLife, rng.range(6, 14), 0);
    },
    emitSparks(x, y, rng, count) {
      for (let i = 0; i < count; i += 1) {
        spawn('spark', x, y, rng.range(-320, 320), rng.range(-280, 40), PARTICLES.sparkLife, rng.range(3, 6.5), rng.range(35, 55));
      }
    },
    emitFlames(x, y, rng) {
      spawn('flame', x + rng.range(-14, 14), y, rng.range(-40, 40), rng.range(60, 160), PARTICLES.flameLife, rng.range(5, 11), rng.range(190, 260));
    },
    emitDust(x, y, rng) {
      spawn('dust', x + rng.range(-20, 20), y, rng.range(-60, 60), rng.range(-70, -15), 36, rng.range(4, 10), 28);
    },
    update() {
      for (const p of pool) {
        if (!p.active) continue;
        p.life -= 1;
        if (p.life <= 0) { p.active = false; continue; }
        p.x += p.vx / 60;
        p.y += p.vy / 60;
        if (p.kind === 'spark') p.vy += 420 / 60;
        if (p.kind === 'smoke' || p.kind === 'dust') { p.size += 0.25; p.vx *= 0.98; }
      }
    },
    draw(ctx) {
      for (const p of pool) {
        if (!p.active) continue;
        const t = p.life / p.maxLife;
        if (p.kind === 'smoke') {
          ctx.fillStyle = 'rgba(200,205,220,' + (0.35 * t).toFixed(3) + ')';
        } else if (p.kind === 'dust') {
          ctx.fillStyle = 'rgba(210,150,90,' + (0.4 * t).toFixed(3) + ')';
        } else if (p.kind === 'flame') {
          ctx.fillStyle = 'hsla(' + Math.round(p.hue) + ',100%,62%,' + (0.85 * t).toFixed(3) + ')';
        } else {
          ctx.fillStyle = 'hsla(' + Math.round(p.hue) + ',100%,68%,' + t.toFixed(3) + ')';
        }
        if (p.kind === 'spark') {
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = Math.max(1, p.size * 0.5);
          ctx.beginPath();
          ctx.moveTo(p.x - p.vx / 30, p.y - p.vy / 30);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.5, p.size * (p.kind === 'spark' ? t : 1)), 0, Math.PI * 2);
        ctx.fill();
      }
    },
    activeCount() {
      let n = 0;
      for (const p of pool) if (p.active) n += 1;
      return n;
    },
    clear() { for (const p of pool) p.active = false; },
  };
}
