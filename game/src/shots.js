// Deterministic screenshot scenes: a fresh seeded race stepped to a fixed tick with a scripted
// driver. Shot mode only ever reads its own fresh state — it never touches a live race.
import { LIVERIES } from './config.js';
import { createRace, stepRace, PHASE_RACING } from './physics.js';

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function dzOf(state, r) {
  let dz = r.z - state.player.z;
  const len = state.track.trackLength;
  if (dz < -len / 2) dz += len;
  if (dz > len / 2) dz -= len;
  return dz;
}

// Calm driver: road centre with a gentle weave. Finishes races reliably.
function weaveInput(state, useBoost) {
  const p = state.player;
  const steer = clamp(-p.x * 1.4 + Math.sin(state.tick * 0.02) * 0.25, -1, 1);
  return { steer, throttle: 1, brake: 0, drift: false, boost: useBoost && state.boostCharge >= 1 };
}

function scriptedInput(state, mode) {
  if (mode === 'boost') return weaveInput(state, true);
  return weaveInput(state, false);
}

function rivalAheadDz(state) {
  let best = Infinity;
  for (const r of state.racers) {
    if (r.isPlayer) continue;
    const dz = dzOf(state, r);
    if (dz > 0 && dz < best) best = dz;
  }
  return best;
}

// Avoid driver: steer away from the nearest rival so combo survives the wait.
function avoidInput(state) {
  const p = state.player;
  let rival = null;
  let bestDz = Infinity;
  for (const r of state.racers) {
    if (r.isPlayer) continue;
    const dz = dzOf(state, r);
    if (Math.abs(dz) < bestDz) { bestDz = Math.abs(dz); rival = r; }
  }
  if (!rival || bestDz > 700) return weaveInput(state, false);
  const targetX = clamp(p.x + (p.x <= rival.x ? -0.7 : 0.7), -0.95, 0.95);
  const steer = clamp((targetX - p.x) * 2.2, -1, 1);
  const brake = bestDz < 350 && Math.abs(rival.x - p.x) < 0.6 ? 1 : 0;
  return { steer, throttle: brake ? 0 : 1, brake, drift: false, boost: false };
}

// One staged near-miss pass: place a rival just ahead at pass distance on
// the side with room (lateral 0.65 is inside the near-miss window 0.28..0.72
// but outside the collision box 0.55), then hold the line until it registers.
// Throwaway shot state only — simulation logic is never touched.
function stagedPass(state) {
  const p = state.player;
  const len = state.track.trackLength;
  // Build speed first so the closing gap is decisive.
  for (let i = 0; i < 600 && p.speed < 9000 && !p.finished; i += 1) {
    stepRace(state, weaveInput(state, false));
  }
  let rival = null;
  let bestDz = Infinity;
  for (const r of state.racers) {
    // Racer 0 holds a choreographed line early in the race — never stage it.
    if (r.isPlayer || r.index === 0) continue;
    const dz = Math.abs(dzOf(state, r));
    if (dz < bestDz) { bestDz = dz; rival = r; }
  }
  if (!rival) return;
  const side = p.x >= 0 ? -1 : 1;
  rival.z = (p.z + 650) % len;
  rival.x = clamp(p.x + side * 0.68, -0.95, 0.95);
  rival.speed = Math.max(3000, p.speed - 4000);
  rival.nearMissArmed = true;
  rival.laneTarget = rival.x;
  rival.laneTimer = 9999;
  rival.lap = p.lap;
  rival.totalProgress = (rival.lap - 1) * len + rival.z;
  rival.prevProgress = rival.totalProgress;
  const before = state.nearMissCount;
  for (let i = 0; i < 240 && state.nearMissCount === before; i += 1) {
    rival.laneTarget = rival.x;
    const steer = clamp(((rival.x - side * 0.68) - p.x) * 2.5, -1, 1);
    stepRace(state, { steer, throttle: 1, brake: 0, drift: false, boost: false });
    if (state.player.finished) return;
  }
  // Park the passed rival far ahead so it cannot rear-end the combo away.
  rival.z = (p.z + 9000) % len;
  rival.totalProgress = (rival.lap - 1) * len + rival.z;
  rival.prevProgress = rival.totalProgress;
}

// Stage two near-miss passes back to back so combo reaches x2 with the decay
// bar alive. The pack is moved far ahead first so no stray collision can
// reset the combo between passes.
function stageNearMissPair(state) {
  const p = state.player;
  const len = state.track.trackLength;
  let spread = 0;
  for (const r of state.racers) {
    if (r.isPlayer) continue;
    spread += 1;
    r.z = (p.z + 12000 + spread * 1200) % len;
    r.x = spread % 2 === 0 ? -0.4 : 0.4;
    r.lap = p.lap;
    r.totalProgress = (r.lap - 1) * len + r.z;
    r.prevProgress = r.totalProgress;
  }
  stagedPass(state);
  if (state.player.finished || state.combo === 0) return;
  // Build speed back up while the cooldown ticks down, then wait out any
  // remainder — total gap stays inside the combo decay delay (120 ticks).
  for (let i = 0; i < 300 && p.speed < 9000; i += 1) stepRace(state, weaveInput(state, false));
  for (let i = 0; i < 200 && state.player.nearMissCooldown > 0; i += 1) {
    stepRace(state, avoidInput(state));
  }
  stagedPass(state);
}

export function stageShot(name, seed) {
  const state = createRace(seed, LIVERIES[1]);
  const mode = name || 'start';

  if (mode === 'start') {
    // Grid + countdown lights (all lit). Explicit staggered 2-wide grid staged
    // behind the start line so all 8 cars fit the frame clear of the HUD.
    for (let i = 0; i < 130; i += 1) stepRace(state, { steer: 0, throttle: 0, brake: 0, drift: false, boost: false });
    const len = state.track.trackLength;
    const player = state.player;
    player.z = len - 3400;
    player.x = 0.3;
    player.totalProgress = player.z - len;
    player.prevProgress = player.totalProgress;
    const rows = [2600, 2100, 1600, 1150];
    let slot = 0;
    for (const r of state.racers) {
      if (r.isPlayer) continue;
      const row = Math.floor(slot / 2);
      const col = slot % 2;
      r.z = (player.z + rows[row]) % len;
      r.x = col === 0 ? -0.3 : 0.3;
      r.laneTarget = r.x;
      r.lap = 1;
      r.totalProgress = r.z - len;
      r.prevProgress = r.totalProgress;
      slot += 1;
    }
    return { state, screen: 'race', extras: {} };
  }

  if (mode === 'nearmiss') {
    // Reach lap 2 first so the combo decay bar is live, then stage the x2 moment.
    for (let i = 0; i < 60 * 60 && state.player.lap < 2 && !state.player.finished; i += 1) {
      stepRace(state, weaveInput(state, true));
    }
    stageNearMissPair(state);
    for (let k = 0; k < 30; k += 1) stepRace(state, avoidInput(state));
    // Stage the passed rival close beside the player for the still: just ahead
    // at pass distance on the side with room. No further steps, so the x2
    // combo banked by the pair stays exactly as displayed.
    const p = state.player;
    const len = state.track.trackLength;
    let rival = null;
    let bestDz = Infinity;
    for (const r of state.racers) {
      if (r.isPlayer || r.index === 0) continue;
      const dz = Math.abs(dzOf(state, r));
      if (dz < bestDz) { bestDz = dz; rival = r; }
    }
    const side = p.x >= 0 ? -1 : 1;
    if (rival) {
      rival.z = (p.z + 600) % len;
      rival.x = clamp(p.x + side * 0.62, -0.95, 0.95);
      rival.speed = Math.max(3000, p.speed - 1500);
      rival.laneTarget = rival.x;
      rival.lap = p.lap;
      rival.totalProgress = (rival.lap - 1) * len + rival.z;
      rival.prevProgress = rival.totalProgress;
    }
    const extras = { forceSparks: true, sparkSide: side };
    return { state, screen: 'race', extras };
  }

  if (mode === 'finish') {
    // Stage the player just past the line during countdown so all three
    // recorded lap times are full circuits (no grid-stub lap).
    state.player.z = 100;
    state.player.totalProgress = 100;
    state.player.prevProgress = 100;
    // Bank a x2 combo, then drive to the flag.
    stageNearMissPair(state);
    for (let i = 0; i < 60 * 60 * 4 && !state.player.finished; i += 1) {
      stepRace(state, weaveInput(state, true));
      if (state.phase !== PHASE_RACING && state.phase !== 'countdown') break;
    }
    if (!state.player.finished) {
      // Fast-forward the player to just before the line for a guaranteed crossing frame.
      state.player.z = state.track.trackLength - 900;
      state.player.speed = 10000;
      state.player.lap = 3;
      for (let i = 0; i < 20; i += 1) stepRace(state, { steer: 0, throttle: 1, brake: 0, drift: false, boost: false });
    }
    if (state.player.finished) {
      // Stage the crossing frame: line + gantry large in frame ahead of the car.
      state.player.z = state.track.trackLength - 600;
    }
    return { state, screen: state.player.finished ? 'results' : 'race', extras: {} };
  }

  const targetTicks = mode === 'combo' ? 60 * 45 : 60 * 40;
  for (let i = 0; i < targetTicks; i += 1) {
    stepRace(state, scriptedInput(state, mode));
    if (mode === 'boost' && state.boostActiveTicks > 60 && state.player.speed > 13200) {
      // Hero moment: boost active at speed with a rival at drafting distance ahead.
      const dz = rivalAheadDz(state);
      if (dz >= 500 && dz <= 1600) break;
      if (state.boostActiveTicks > 150) break;
    }
    if (mode === 'combo' && state.comboMultiplier >= 4) break;
    if (state.phase !== PHASE_RACING && state.phase !== 'countdown') break;
  }

  const extras = {};
  if (mode === 'boost') {
    extras.forceFlames = true;
    // Display-consistent combo while boosting: a banked x2 with decay refreshed.
    if (state.comboMultiplier < 2) {
      state.combo = Math.max(state.combo, 3);
      state.comboMultiplier = 2;
      state.comboDecayTicks = 120;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      state.nearMissCount = Math.max(state.nearMissCount, 3);
    }
  }
  return { state, screen: state.player.finished ? 'results' : 'race', extras };
}
