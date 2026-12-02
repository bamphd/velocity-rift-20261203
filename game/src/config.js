// VELOCITY RIFT GP — central tuning. One place for every number the race feels.
export const VIEW = { width: 1280, height: 720, pixelScale: 2 };
export const STEP = 1 / 60;
export const MAX_BACKLOG_STEPS = 5;

export const RACE = {
  laps: 3,
  racerCount: 8,
  timeLimitTicks: 60 * 60 * 6,
  countdownTicks: 60 * 3,
  stallTicks: 60 * 4,
  stallPenaltyTicks: 60 * 2,
};

export const ROAD = {
  segmentLength: 200,
  rumbleSegments: 3,
  lanes: 3,
  roadWidth: 2200,
  cameraHeight: 1100,
  cameraDepth: 0.84,
  drawSegments: 220,
  fogDensity: 5,
  offroadFactor: 0.55,
  corridorLimit: 2.4,
};

export const PLAYER_CAR = {
  accel: 90,
  brakeDecel: 220,
  drag: 12,
  maxSpeedBase: 11500,
  steerRate: 2.4,
  centrifugal: 0.31,
  driftGripLoss: 0.45,
  driftSteerBoost: 1.6,
  boostTopSpeedGain: 0.35,
  boostDurationTicks: 60 * 3,
  boostCooldownTicks: 60 * 2,
  boostChargePerTick: 0.0035,
  draftRange: 1400,
  draftWindow: 0.55,
};

export const COMBO = {
  nearMissWindow: 0.72,
  nearMissMinClosing: 1200,
  nearMissCooldownTicks: 90,
  decayDelayTicks: 60 * 2,
  decayRate: 0.35,
  maxMultiplier: 8,
  shieldPerRun: 1,
};

export const LIVERIES = [
  { id: 'volt', name: 'VOLT STING', topSpeed: 1.08, accel: 1.0, grip: 0.92, body: '#ffe83d', trim: '#111111', stripe: '#ff2e7e' },
  { id: 'crimson', name: 'CRIMSON FALCON', topSpeed: 1.0, accel: 1.12, grip: 1.0, body: '#ff3040', trim: '#1a1a2e', stripe: '#ffffff' },
  { id: 'azure', name: 'AZURE VIPER', topSpeed: 0.96, accel: 0.95, grip: 1.15, body: '#2ec5ff', trim: '#0b1026', stripe: '#7dff6a' },
];

export const AI_TRAITS = [
  { topSpeed: 0.98, accel: 1.05, grip: 1.0, aggression: 0.8 },
  { topSpeed: 1.02, accel: 0.95, grip: 0.95, aggression: 0.6 },
  { topSpeed: 0.95, accel: 1.1, grip: 1.05, aggression: 0.7 },
  { topSpeed: 1.0, accel: 1.0, grip: 1.0, aggression: 0.5 },
  { topSpeed: 0.97, accel: 1.02, grip: 1.1, aggression: 0.9 },
  { topSpeed: 1.01, accel: 0.98, grip: 0.98, aggression: 0.4 },
  { topSpeed: 0.94, accel: 1.08, grip: 1.02, aggression: 0.75 },
];

export const PARTICLES = { budget: 420, smokeLife: 50, sparkLife: 24, flameLife: 18 };

export const STORAGE_KEY = 'velocity-rift-gp-best-v1';
