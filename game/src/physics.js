// Race simulation: fixed-step physics, lap logic, collisions, draft/boost, combo, positions.
// Everything here is pure simulation — no canvas, no audio, no wall-clock reads.
import { COMBO, PLAYER_CAR, RACE, ROAD, STEP } from './config.js';
import { makeStreams } from './random.js';
import { buildTrack } from './track.js';
import { makeRacer, placeOnGrid, updateRival } from './rivals.js';

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function createRace(seed, livery) {
  const streams = makeStreams(seed);
  const track = buildTrack(streams);
  const racers = [];
  for (let i = 0; i < RACE.racerCount; i += 1) {
    racers.push(makeRacer(i, i === RACE.racerCount - 1, livery, streams));
  }
  const player = racers[RACE.racerCount - 1];
  placeOnGrid(racers, track.trackLength);

  const state = {
    seed,
    streams,
    track,
    racers,
    player,
    livery,
    phase: PHASE_COUNTDOWN,
    tick: 0,
    raceTick: 0,
    countdownLeft: RACE.countdownTicks,
    boostCharge: 0,
    boostActiveTicks: 0,
    boostCooldownTicks: 0,
    combo: 0,
    comboMultiplier: 1,
    comboDecayTicks: 0,
    bestCombo: 0,
    nearMissCount: 0,
    score: 0,
    shieldLeft: COMBO.shieldPerRun,
    shieldPickupZ: track.trackLength * 0.42,
    shieldTaken: false,
    trauma: 0,
    events: [],
    positions: [],
    finishedCount: 0,
    playerPosition: RACE.racerCount,
    stallRespawnTicks: 0,
    hitCooldowns: {},
  };
  updatePositions(state);
  return state;
}

function raceProgress(racer, trackLength) {
  return (racer.lap - 1) * trackLength + racer.z;
}

function updatePositions(state) {
  const sorted = [...state.racers].sort((a, b) => raceProgress(b, state.track.trackLength) - raceProgress(a, state.track.trackLength));
  state.positions = sorted;
  state.playerPosition = sorted.indexOf(state.player) + 1;
}

function crossStartLine(state, racer, prevZ, newZ) {
  const len = state.track.trackLength;
  if (prevZ > len * 0.9 && newZ < len * 0.1) {
    const lapTime = state.raceTick - racer.lapStartTick;
    if (racer.lap > 1 || state.raceTick > 600) {
      racer.lapTimes.push(lapTime);
      if (racer.bestLapTicks === 0 || lapTime < racer.bestLapTicks) racer.bestLapTicks = lapTime;
    }
    racer.lapStartTick = state.raceTick;
    racer.lap += 1;
    if (racer.lap > RACE.laps && !racer.finished) {
      racer.finished = true;
      racer.finishTick = state.raceTick;
      state.finishedCount += 1;
      if (racer.isPlayer) state.events.push({ type: 'playerFinish' });
    }
    if (racer.isPlayer) state.events.push({ type: 'lap', lap: racer.lap });
  }
}

function moveRacer(state, racer, distance) {
  const len = state.track.trackLength;
  const subSteps = Math.max(1, Math.ceil(Math.abs(distance) / (ROAD.segmentLength * 0.5)));
  const stepDist = distance / subSteps;
  for (let i = 0; i < subSteps; i += 1) {
    const prevZ = racer.z;
    racer.z += stepDist;
    if (racer.z >= len) racer.z -= len;
    if (racer.z < 0) racer.z += len;
    crossStartLine(state, racer, prevZ, racer.z);
  }
  racer.prevProgress = racer.totalProgress;
  racer.totalProgress = raceProgress(racer, len);
}

function updatePlayer(state, input) {
  const p = state.player;
  const trait = p.trait;
  const boosting = state.boostActiveTicks > 0;
  const topSpeed = PLAYER_CAR.maxSpeedBase * trait.topSpeed * (boosting ? 1 + PLAYER_CAR.boostTopSpeedGain : 1);
  const speedRatio = p.speed / PLAYER_CAR.maxSpeedBase;

  if (state.stallRespawnTicks > 0) {
    state.stallRespawnTicks -= 1;
    p.speed = 0;
    if (state.stallRespawnTicks === 0) {
      p.x = 0;
      state.events.push({ type: 'respawn' });
    }
    return;
  }

  if (input.throttle > 0) p.speed += PLAYER_CAR.accel * trait.accel * 60 * STEP;
  if (input.brake > 0) p.speed -= PLAYER_CAR.brakeDecel * 60 * STEP;
  if (input.throttle === 0 && input.brake === 0) p.speed -= PLAYER_CAR.drag * 60 * STEP * speedRatio;

  const grip = trait.grip * (input.drift ? PLAYER_CAR.driftGripLoss : 1);
  const steerPower = PLAYER_CAR.steerRate * (input.drift ? PLAYER_CAR.driftSteerBoost : 1) * grip;
  p.x += input.steer * steerPower * speedRatio * STEP * 2;
  const curve = state.track.curveAt(p.z);
  p.x -= curve * PLAYER_CAR.centrifugal * speedRatio * STEP * 2;
  p.steerVisual = input.steer;

  p.offroad = Math.abs(p.x) > 1;
  if (p.offroad) p.speed -= PLAYER_CAR.brakeDecel * 0.35 * 60 * STEP * speedRatio;

  // Corridor is authoritative: beyond the limit the car is reset to the road edge with a penalty.
  if (Math.abs(p.x) > ROAD.corridorLimit) {
    p.x = clamp(p.x, -1, 1);
    p.speed *= 0.6;
    state.events.push({ type: 'corridorReset' });
  }

  p.speed = clamp(p.speed, 0, topSpeed);

  // Stall detection: nearly stopped for a long stretch triggers a respawn with a time penalty.
  if (p.speed < 200 && state.phase === PHASE_RACING) {
    p.stalledTicks += 1;
    if (p.stalledTicks > RACE.stallTicks) {
      p.stalledTicks = 0;
      state.stallRespawnTicks = RACE.stallPenaltyTicks;
      state.events.push({ type: 'stall' });
    }
  } else {
    p.stalledTicks = 0;
  }

  moveRacer(state, p, p.speed * STEP);
}

function updateDraftAndBoost(state, input) {
  const p = state.player;
  let drafting = false;
  for (const r of state.racers) {
    if (r.isPlayer) continue;
    let dz = r.z - p.z;
    if (dz < -state.track.trackLength / 2) dz += state.track.trackLength;
    if (dz > state.track.trackLength / 2) dz -= state.track.trackLength;
    if (dz > 0 && dz < PLAYER_CAR.draftRange && Math.abs(r.x - p.x) < PLAYER_CAR.draftWindow && p.speed > 3000) {
      drafting = true;
      break;
    }
  }
  if (drafting && state.boostActiveTicks === 0) {
    state.boostCharge = clamp(state.boostCharge + PLAYER_CAR.boostChargePerTick, 0, 1);
    if (state.boostCharge >= 1) state.events.push({ type: 'boostReady' });
  }
  if (state.boostCooldownTicks > 0) state.boostCooldownTicks -= 1;
  if (state.boostActiveTicks > 0) {
    state.boostActiveTicks -= 1;
    if (state.boostActiveTicks === 0) state.boostCooldownTicks = PLAYER_CAR.boostCooldownTicks;
  } else if (input.boost && state.boostCharge >= 1 && state.boostCooldownTicks === 0) {
    state.boostActiveTicks = PLAYER_CAR.boostDurationTicks;
    state.boostCharge = 0;
    state.trauma = Math.min(1, state.trauma + 0.35);
    state.events.push({ type: 'boost' });
  }
  return drafting;
}

function updateCombo(state) {
  const p = state.player;
  if (p.nearMissCooldown > 0) p.nearMissCooldown -= 1;

  // Forgiving early game: combo decay only starts from lap 2.
  if (state.combo > 0 && p.lap >= 2) {
    state.comboDecayTicks -= 1;
    if (state.comboDecayTicks <= 0) {
      state.combo = Math.max(0, state.combo - COMBO.decayRate * STEP * 10);
      state.comboMultiplier = 1 + Math.floor(state.combo / 2);
      if (state.combo <= 0) state.comboMultiplier = 1;
    }
  }
  state.bestCombo = Math.max(state.bestCombo, state.combo);
}

function checkNearMiss(state) {
  const p = state.player;
  if (p.nearMissCooldown > 0) return;
  for (const r of state.racers) {
    if (r.isPlayer) continue;
    let dz = r.z - p.z;
    if (dz < -state.track.trackLength / 2) dz += state.track.trackLength;
    if (dz > state.track.trackLength / 2) dz -= state.track.trackLength;
    const closing = p.speed - r.speed;
    const lateral = Math.abs(r.x - p.x);
    if (Math.abs(dz) < 650 && lateral > 0.25 && lateral < COMBO.nearMissWindow && closing > COMBO.nearMissMinClosing && r.nearMissArmed) {
      r.nearMissArmed = false;
      p.nearMissCooldown = COMBO.nearMissCooldownTicks;
      state.combo += 1;
      state.comboMultiplier = Math.min(COMBO.maxMultiplier, 1 + Math.floor(state.combo / 2));
      state.comboDecayTicks = COMBO.decayDelayTicks;
      state.nearMissCount += 1;
      state.score += 100 * state.comboMultiplier;
      state.events.push({ type: 'nearMiss', multiplier: state.comboMultiplier, x: r.x });
      break;
    }
    if (Math.abs(dz) > 900) r.nearMissArmed = true;
  }
}

function resolveCollisions(state) {
  const racers = state.racers;
  const len = state.track.trackLength;
  // Stable snapshot, fixed pair order: collisions never depend on iteration luck.
  const snap = racers.map((r) => ({ z: r.z, x: r.x, speed: r.speed }));
  for (let i = 0; i < racers.length; i += 1) {
    for (let j = i + 1; j < racers.length; j += 1) {
      let dz = snap[j].z - snap[i].z;
      if (dz < -len / 2) dz += len;
      if (dz > len / 2) dz -= len;
      const dx = snap[j].x - snap[i].x;
      // Forgiving early hitbox: lap 1 uses a looser box so the opening stays fun.
      const hitZ = state.player.lap === 1 ? 260 : 380;
      const hitX = state.player.lap === 1 ? 0.42 : 0.55;
      if (Math.abs(dz) < hitZ && Math.abs(dx) < hitX) {
        const a = racers[i];
        const b = racers[j];
        const push = dx >= 0 ? 0.08 : -0.08;
        a.x -= push;
        b.x += push;
        const slower = Math.min(a.speed, b.speed);
        const faster = Math.max(a.speed, b.speed);
        const hitSpeed = slower + (faster - slower) * 0.35;
        a.speed = hitSpeed;
        b.speed = hitSpeed;
        // One contact = one crash: pair cooldown stops an overlap from
        // re-firing crash/combo-reset/trauma every tick while cars touch.
        const pairKey = i * 16 + j;
        const lastHit = state.hitCooldowns[pairKey] ?? -1000;
        if (a.isPlayer || b.isPlayer) {
          if (state.raceTick - lastHit >= 30) {
            state.hitCooldowns[pairKey] = state.raceTick;
            state.trauma = Math.min(1, state.trauma + 0.5);
            if (state.shieldLeft > 0 && state.player.lap >= 1) {
              state.shieldLeft -= 1;
              state.events.push({ type: 'shieldSave' });
            } else {
              state.combo = 0;
              state.comboMultiplier = 1;
              state.events.push({ type: 'crash' });
            }
            state.events.push({ type: 'scrape', x: state.player.x });
          }
        }
      }
    }
  }
}

function checkShieldPickup(state) {
  if (state.shieldTaken) return;
  const p = state.player;
  let dz = state.shieldPickupZ - p.z;
  if (dz < -state.track.trackLength / 2) dz += state.track.trackLength;
  if (dz > state.track.trackLength / 2) dz -= state.track.trackLength;
  if (Math.abs(dz) < 400 && Math.abs(p.x - 0.5) < 0.4) {
    state.shieldTaken = true;
    state.shieldLeft += 1;
    state.events.push({ type: 'shieldPickup' });
  }
}

export function stepRace(state, input) {
  state.events = [];
  state.tick += 1;

  if (state.phase === PHASE_COUNTDOWN) {
    state.countdownLeft -= 1;
    if (state.countdownLeft % 60 === 0 && state.countdownLeft > 0) state.events.push({ type: 'beep' });
    if (state.countdownLeft <= 0) {
      state.phase = PHASE_RACING;
      state.events.push({ type: 'go' });
      for (const r of state.racers) r.lapStartTick = 0;
    }
    return state.events;
  }

  if (state.phase === PHASE_FINISHED) return state.events;

  state.raceTick += 1;

  // Race-time limit guarantees a finish always exists.
  if (state.raceTick >= RACE.timeLimitTicks && !state.player.finished) {
    state.player.finished = true;
    state.player.finishTick = state.raceTick;
    state.events.push({ type: 'timeLimit' });
  }

  const leaderProgress = Math.max(...state.racers.map((r) => raceProgress(r, state.track.trackLength)));

  updatePlayer(state, input);
  for (const r of state.racers) {
    if (r.isPlayer || r.finished) continue;
    const prevZ = r.z;
    updateRival(r, leaderProgress, state.track, state.streams, state.raceTick);
    crossStartLine(state, r, prevZ, r.z);
    r.prevProgress = r.totalProgress;
    r.totalProgress = raceProgress(r, state.track.trackLength);
  }

  const drafting = updateDraftAndBoost(state, input);
  state.drafting = drafting;
  checkNearMiss(state);
  updateCombo(state);
  resolveCollisions(state);
  checkShieldPickup(state);
  updatePositions(state);

  state.score += Math.floor(state.player.speed / 1000);
  state.trauma = Math.max(0, state.trauma - STEP * 1.8);

  if (state.player.finished) {
    state.phase = PHASE_FINISHED;
    state.events.push({ type: 'raceOver' });
  }
  return state.events;
}

export function stateHash(state) {
  const values = [];
  for (const r of state.racers) values.push(r.z, r.x * 1000, r.speed, r.lap);
  values.push(state.score, state.combo, state.boostCharge * 1000, state.raceTick);
  return values;
}
