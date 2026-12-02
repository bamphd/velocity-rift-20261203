// Rift Canyon Circuit: a closed segment loop with curves, hills, braking zones and canyon walls.
// The track stream is consumed once at build time, in segment order, so every seed rebuilds identically.
import { ROAD } from './config.js';

function easeIn(a, b, t) { return a + (b - a) * t * t; }
function easeInOut(a, b, t) { return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function buildTrack(streams) {
  const rng = streams.track;
  const segments = [];
  let lastY = 0;

  function addSegment(curve, y) {
    const n = segments.length;
    segments.push({
      index: n,
      curve,
      y1: lastY,
      y2: y,
      color: Math.floor(n / ROAD.rumbleSegments) % 2,
      braking: false,
      chevron: 0,
      sprites: [],
    });
    lastY = y;
  }

  function addRoad(enter, hold, leave, curve, dy) {
    const startY = lastY;
    const endY = startY + dy;
    const total = enter + hold + leave;
    for (let i = 0; i < enter; i += 1) addSegment(easeIn(0, curve, i / enter), easeInOut(startY, endY, i / total));
    for (let i = 0; i < hold; i += 1) addSegment(curve, easeInOut(startY, endY, (enter + i) / total));
    for (let i = 0; i < leave; i += 1) addSegment(easeIn(curve, 0, i / leave), easeInOut(startY, endY, (enter + hold + i) / total));
  }

  function addStraight(n) { addRoad(n, n, n, 0, 0); }
  function addHill(n, h) { addRoad(n, n, n, 0, h); }
  function addCurve(n, curve, h) { addRoad(n, n, n, curve, h); }
  function addSCurves() {
    addRoad(25, 25, 25, -2, 0);
    addRoad(25, 25, 25, 2, 0);
    addRoad(25, 25, 25, 3, 10);
    addRoad(25, 25, 25, -3, -10);
    addRoad(25, 25, 25, -2, 0);
  }

  addStraight(20);
  addHill(30, 20);
  addSCurves();
  addCurve(40, 3, 15);
  addStraight(15);
  addHill(35, -25);
  addCurve(45, -4, 0);
  addSCurves();
  addHill(30, 30);
  addCurve(35, 2, -20);
  addStraight(20);
  addCurve(50, -5, 10);
  addHill(25, -15);
  addSCurves();
  addCurve(30, 4, 0);
  addStraight(25);

  // Close the loop: ease the final heights back to the start height.
  const closeCount = 30;
  for (let i = 0; i < closeCount; i += 1) {
    addSegment(0, easeInOut(lastY, 0, i / closeCount));
  }

  // Braking zones: any segment whose curve magnitude is high flags the segments before it.
  for (let i = 0; i < segments.length; i += 1) {
    if (Math.abs(segments[i].curve) >= 2.5) {
      for (let j = 1; j <= 6; j += 1) {
        const prev = segments[(i - j + segments.length) % segments.length];
        prev.braking = true;
        prev.chevron = segments[i].curve > 0 ? 1 : -1;
      }
    }
  }

  // Canyon rocks and cacti from the track stream, in order.
  for (let i = 0; i < segments.length; i += 7) {
    const side = rng.next() < 0.5 ? -1 : 1;
    segments[i].sprites.push({ kind: rng.next() < 0.7 ? 'rock' : 'cactus', offset: side * rng.range(2.2, 5.5), scale: rng.range(0.7, 1.6) });
    if (rng.next() < 0.4) {
      segments[i].sprites.push({ kind: 'rock', offset: -side * rng.range(2.5, 6), scale: rng.range(0.5, 1.2) });
    }
  }

  const trackLength = segments.length * ROAD.segmentLength;
  const outline = buildOutline(segments);

  function segmentAt(z) {
    const idx = Math.floor(((z % trackLength) + trackLength) % trackLength / ROAD.segmentLength);
    return segments[idx];
  }

  function curveAt(z) { return segmentAt(z).curve; }

  function heightAt(z) {
    const pos = (((z % trackLength) + trackLength) % trackLength) / ROAD.segmentLength;
    const seg = segments[Math.floor(pos) % segments.length];
    const frac = pos - Math.floor(pos);
    return seg.y1 + (seg.y2 - seg.y1) * frac;
  }

  return { segments, trackLength, outline, segmentAt, curveAt, heightAt };
}

function buildOutline(segments) {
  const points = [];
  let x = 0;
  let y = 0;
  let heading = 0;
  for (let i = 0; i < segments.length; i += 1) {
    heading += segments[i].curve * 0.0042;
    x += Math.sin(heading) * 10;
    y -= Math.cos(heading) * 10;
    if (i % 4 === 0) points.push({ x, y });
  }
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  return points.map((p) => ({ x: (p.x - minX) / spanX, y: (p.y - minY) / spanY }));
}

export function outlinePoint(outline, progress) {
  const n = outline.length;
  const pos = clamp(progress, 0, 1) * n;
  const i = Math.floor(pos) % n;
  const j = (i + 1) % n;
  const f = pos - Math.floor(pos);
  return { x: outline[i].x + (outline[j].x - outline[i].x) * f, y: outline[i].y + (outline[j].y - outline[i].y) * f };
}
