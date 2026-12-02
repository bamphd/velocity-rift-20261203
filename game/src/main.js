// VELOCITY RIFT GP entry point: fixed-step accumulator, screens, shot mode, best-score storage.
// The rAF timestamp only feeds the accumulator; simulation itself counts ticks.
import { LIVERIES, MAX_BACKLOG_STEPS, STEP, STORAGE_KEY, VIEW } from './config.js';
import { createInput } from './input.js';
import { createRace, stepRace } from './physics.js';
import { createParticles } from './particles.js';
import { createAudio } from './audio.js';
import { renderRace } from './render.js';
import { drawHud, drawMenu, drawResults } from './hud.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const shotSeed = Number(params.get('seed') || '7') >>> 0;

let selectedLivery = 1;
let screen = 'menu';
let race = createRace(7, LIVERIES[selectedLivery]);
let particles = createParticles();
let audio = createAudio();
let popups = [];
let best = loadBest();
let lastTime = 0;
let accumulator = 0;
let paused = false;
let shakeTick = 0;
let lastPlayerScreen = null;

function loadBest() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    return null;
  }
}

function saveBest() {
  const entry = {
    position: race.playerPosition,
    ticks: race.player.finishTick || race.raceTick,
    combo: 1 + Math.floor(race.bestCombo / 2),
    score: race.score,
  };
  if (!best || entry.position < best.position || (entry.position === best.position && entry.ticks < best.ticks)) {
    best = entry;
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entry)); } catch (err) { /* memory fallback */ }
  }
}

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(VIEW.width * dpr);
  canvas.height = Math.round(VIEW.height * dpr);
  ctx.setTransform(canvas.width / VIEW.width, 0, 0, canvas.height / VIEW.height, 0, 0);
}

function announce(text) { if (statusEl) statusEl.textContent = text; }

function addPopup(text, color) {
  popups.push({ text, color: color || '#ffe83d', life: 70 });
  if (popups.length > 3) popups.shift();
}

function handleEvents(events) {
  for (const e of events) {
    if (e.type === 'beep') audio.beep();
    if (e.type === 'go') { audio.go(); addPopup('GO!', '#7dff6a'); announce('Race started'); }
    if (e.type === 'boost') { audio.boost(); addPopup('RIFT BOOST!', '#00e5ff'); }
    if (e.type === 'boostReady') audio.boostReady();
    if (e.type === 'nearMiss') { audio.nearMiss(); addPopup('NEAR MISS x' + e.multiplier, '#ffe83d'); }
    if (e.type === 'crash') { audio.crash(); addPopup('CRASH!', '#ff3040'); }
    if (e.type === 'scrape' || e.type === 'corridorReset') {
      audio.scrape();
      if (lastPlayerScreen) {
        const side = race.player.x >= 0 ? 1 : -1;
        const sx = lastPlayerScreen.x + side * lastPlayerScreen.w * 0.52;
        particles.emitSparks(sx, lastPlayerScreen.y + 16, race.streams.effects, 18);
      }
    }
    if (e.type === 'shieldSave') { audio.shield(); addPopup('SHIELD SAVE!', '#00e5ff'); }
    if (e.type === 'shieldPickup') { audio.shield(); addPopup('SHIELD +1', '#00e5ff'); }
    if (e.type === 'lap') { audio.lap(); addPopup('LAP ' + Math.min(e.lap, 3), '#ffffff'); announce('Lap ' + e.lap); }
    if (e.type === 'stall') addPopup('STALLED!', '#ff9f1c');
    if (e.type === 'respawn') addPopup('BACK ON TRACK', '#cfe0ff');
    if (e.type === 'raceOver') {
      audio.finish();
      saveBest();
      screen = 'results';
      announce('Race complete, position ' + race.playerPosition);
    }
  }
}

function emitParticles(state, input, screenPos) {
  const rng = state.streams.effects;
  const p = state.player;
  if (!screenPos) return;
  const baseY = screenPos.y + screenPos.h * 0.45;
  if (input.drift && p.speed > 4000) {
    particles.emitDriftSmoke(screenPos.x - screenPos.w * 0.3, baseY, rng);
    particles.emitDriftSmoke(screenPos.x + screenPos.w * 0.3, baseY, rng);
  }
  if (state.boostActiveTicks > 0) {
    particles.emitFlames(screenPos.x, baseY, rng);
    particles.emitFlames(screenPos.x, baseY, rng);
  }
  if (p.offroad && p.speed > 3000) particles.emitDust(screenPos.x, baseY, rng);
}

function startRace() {
  race = createRace((shotSeed || 7) + selectedLivery, LIVERIES[selectedLivery]);
  particles = createParticles();
  popups = [];
  screen = 'race';
  paused = false;
  announce('Countdown started');
}

const input = createInput();
const buttons = {
  throttle: document.getElementById('btn-throttle'),
  brake: document.getElementById('btn-brake'),
  drift: document.getElementById('btn-drift'),
  boost: document.getElementById('btn-boost'),
};
input.attach(canvas, buttons);

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { paused = true; accumulator = 0; }
});
window.addEventListener('blur', () => { paused = true; accumulator = 0; });
window.addEventListener('focus', () => { paused = false; });

function frame(now) {
  requestAnimationFrame(frame);
  if (!lastTime) lastTime = now;
  let frameMs = now - lastTime;
  lastTime = now;
  particles.noteFrameTime(frameMs);
  if (frameMs > 250) frameMs = 250;
  if (!paused) accumulator += frameMs / 1000;

  const sample = input.sample();
  if (input.seenInput()) audio.start();
  if (sample.mutePressed) { audio.toggleMute(); audio.click(); }
  if (sample.pausePressed && screen === 'race') paused = !paused;

  let steps = 0;
  while (accumulator >= STEP && steps < MAX_BACKLOG_STEPS) {
    accumulator -= STEP;
    steps += 1;
    if (screen === 'menu') {
      if (sample.leftPressed) { selectedLivery = (selectedLivery + LIVERIES.length - 1) % LIVERIES.length; audio.click(); }
      if (sample.rightPressed) { selectedLivery = (selectedLivery + 1) % LIVERIES.length; audio.click(); }
      if (sample.confirm) { audio.click(); startRace(); }
    } else if (screen === 'race') {
      if (sample.restartPressed) startRace();
      const events = stepRace(race, sample);
      handleEvents(events);
      const extras = {};
      renderRace(ctx, race, null, particles, extras);
      lastPlayerScreen = extras.playerScreen || lastPlayerScreen;
      emitParticles(race, sample, extras.playerScreen);
      particles.update();
      audio.setEngine(race.player.speed / 11500, race.boostActiveTicks > 0);
    } else if (screen === 'results') {
      if (sample.confirm) startRace();
      if (sample.mutePressed) screen = 'menu';
    }
  }
  if (accumulator >= STEP) accumulator = 0;

  for (const pop of popups) pop.life -= 1;
  popups = popups.filter((pop) => pop.life > 0);

  // Render (menu/results still show the track behind the panels).
  const trauma = race.trauma || 0;
  shakeTick += 1;
  const shakeAmp = trauma * trauma * 14;
  const extras = {
    shakeX: Math.sin(shakeTick * 1.7) * shakeAmp,
    shakeY: Math.cos(shakeTick * 2.3) * shakeAmp * 0.7,
    bounce: Math.sin(shakeTick * 0.9) * (race.player.speed / 11500) * 2,
  };
  renderRace(ctx, race, null, particles, extras);
  if (screen === 'menu') drawMenu(ctx, race, selectedLivery, best);
  else if (screen === 'race') drawHud(ctx, race, audio.getLevels(), popups);
  else drawResults(ctx, race);
  if (paused && screen === 'race') {
    ctx.fillStyle = 'rgba(6,8,18,0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED — P to resume', VIEW.width / 2, VIEW.height / 2);
  }
}

resize();

if (shotName) {
  const staged = stageShot(shotName, shotSeed || 7);
  const shotParticles = createParticles();
  const extras = {};
  renderRace(ctx, staged.state, null, shotParticles, extras);
  if (extras.playerScreen && staged.extras.forceFlames) {
    for (let i = 0; i < 40; i += 1) shotParticles.emitFlames(extras.playerScreen.x, extras.playerScreen.y + 30, staged.state.streams.effects);
    shotParticles.update();
    renderRace(ctx, staged.state, null, shotParticles, extras);
  }
  if (extras.playerScreen && staged.extras.forceSparks) {
    const side = staged.extras.sparkSide || 1;
    const sx = extras.playerScreen.x + side * extras.playerScreen.w * 0.95;
    shotParticles.emitSparks(sx, extras.playerScreen.y - 6, staged.state.streams.effects, 64);
    shotParticles.update();
    renderRace(ctx, staged.state, null, shotParticles, extras);
    addPopup('NEAR MISS x' + staged.state.comboMultiplier, '#ffe83d');
  }
  if (staged.screen === 'results') drawResults(ctx, staged.state);
  else drawHud(ctx, staged.state, [0.4, 0.7, 0.5, 0.9, 0.6, 0.8, 0.45, 0.65], popups);
  announce('Screenshot scene ' + shotName);
} else {
  requestAnimationFrame(frame);
}
