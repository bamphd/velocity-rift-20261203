// AI racers: per-car traits, bounded smooth rubber-banding on race progress, lane changes on the AI stream.
import { AI_TRAITS, PLAYER_CAR, ROAD } from './config.js';

const AI_COLORS = [
  { body: '#9b5cff', trim: '#140a2e', stripe: '#ffffff' },
  { body: '#ff9f1c', trim: '#231100', stripe: '#111111' },
  { body: '#3ddc84', trim: '#06231a', stripe: '#ffffff' },
  { body: '#ff5d8f', trim: '#2e0a18', stripe: '#ffe83d' },
  { body: '#4cc9f0', trim: '#0a1e2e', stripe: '#ff3040' },
  { body: '#f1fa8c', trim: '#2e2a0a', stripe: '#9b5cff' },
  { body: '#e0e1dd', trim: '#1b263b', stripe: '#ff9f1c' },
];

export function makeRacer(index, isPlayer, livery, streams) {
  const trait = isPlayer
    ? { topSpeed: livery.topSpeed, accel: livery.accel, grip: livery.grip, aggression: 0 }
    : AI_TRAITS[index % AI_TRAITS.length];
  return {
    index,
    isPlayer,
    name: isPlayer ? 'YOU' : 'RIVAL ' + (index + 1),
    trait,
    colors: isPlayer ? livery : AI_COLORS[index % AI_COLORS.length],
    silhouette: index % 3,
    z: 0,
    x: 0,
    speed: 0,
    steerVisual: 0,
    lap: 1,
    totalProgress: 0,
    prevProgress: 0,
    finished: false,
    finishTick: 0,
    lapStartTick: 0,
    lapTimes: [],
    bestLapTicks: 0,
    laneTarget: 0,
    laneTimer: 0,
    wobblePhase: streams.ai.range(0, Math.PI * 2),
    offroad: false,
    stalledTicks: 0,
    nearMissCooldown: 0,
    nearMissArmed: true,
  };
}

export function placeOnGrid(racers, trackLength) {
  const order = [3, 1, 5, 0, 6, 2, 4, 7];
  for (let slot = 0; slot < racers.length; slot += 1) {
    const racer = racers[order[slot] % racers.length];
    const row = Math.floor(slot / 2);
    const col = slot % 2;
    racer.z = trackLength - (row + 1) * ROAD.segmentLength * 2 - 400;
    racer.x = col === 0 ? -0.45 : 0.45;
    racer.totalProgress = racer.z - trackLength;
    racer.prevProgress = racer.totalProgress;
    racer.laneTarget = racer.x;
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function updateRival(racer, leaderProgress, track, streams, tick) {
  const rng = streams.ai;
  const trait = racer.trait;
  const baseTop = PLAYER_CAR.maxSpeedBase * trait.topSpeed;

  // Rubber band: bounded and smooth, keyed on race progress, traits preserved.
  const gap = leaderProgress - racer.totalProgress;
  const band = clamp(1 + gap * 0.000012, 0.92, 1.08);
  const topSpeed = baseTop * band;

  const curveAhead = track.curveAt(racer.z + ROAD.segmentLength * 8);
  const curveNow = track.curveAt(racer.z);
  const curveLoad = Math.abs(curveAhead) * 0.09 + Math.abs(curveNow) * 0.05;
  const targetSpeed = topSpeed * clamp(1 - curveLoad * (2 - trait.grip), 0.55, 1);

  if (racer.speed < targetSpeed) {
    racer.speed = Math.min(targetSpeed, racer.speed + PLAYER_CAR.accel * trait.accel * 60 * (1 / 60));
  } else {
    racer.speed = Math.max(targetSpeed, racer.speed - PLAYER_CAR.brakeDecel * 0.6 * (1 / 60));
  }

  // Lane changes on the AI stream, in racer order.
  racer.laneTimer -= 1;
  if (racer.laneTimer <= 0) {
    racer.laneTimer = rng.int(120, 360);
    const swing = rng.range(0.3, 0.9) * (rng.next() < 0.5 ? -1 : 1);
    racer.laneTarget = clamp(racer.x + swing * trait.aggression, -0.85, 0.85);
  }
  const steer = clamp((racer.laneTarget - racer.x) * 2.2, -1, 1);
  racer.x += steer * (1 / 60) * (racer.speed / PLAYER_CAR.maxSpeedBase) * 1.4 * trait.grip;
  racer.x -= curveNow * PLAYER_CAR.centrifugal * (racer.speed / PLAYER_CAR.maxSpeedBase) * (1 / 60) * 2;
  racer.x = clamp(racer.x, -ROAD.corridorLimit, ROAD.corridorLimit);
  racer.steerVisual = steer;
  racer.offroad = Math.abs(racer.x) > 1;

  // Choreographed opening: in the first 10 seconds one rival holds a scripted line for an early near-miss.
  if (tick < 600 && racer.index === 0) {
    racer.x = 0.35;
    racer.speed = Math.min(racer.speed, PLAYER_CAR.maxSpeedBase * 0.72);
  }

  racer.z += racer.speed * (1 / 60);
  if (racer.z >= track.trackLength) racer.z -= track.trackLength;
}
