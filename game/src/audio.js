// Web Audio synth only. Nodes are created once and reused — no per-frame allocation, no leaks.
// Gameplay never waits on audio: start() is fire-and-forget and every call is guarded.
export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let muted = false;
  let started = false;
  const levels = [0, 0, 0, 0, 0, 0, 0, 0];

  function ensureContext() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 700;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      return true;
    } catch (err) {
      return false;
    }
  }

  function blip(freq, dur, type, vol, slideTo) {
    if (!ctx || muted) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      gain.gain.setValueAtTime(vol || 0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(ctx.currentTime + dur + 0.02);
    } catch (err) { /* audio must never break the race */ }
  }

  function noiseBurst(dur, vol, freq) {
    if (!ctx || muted) return;
    try {
      const len = Math.floor(ctx.sampleRate * dur);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let seed = 22222;
      for (let i = 0; i < len; i += 1) {
        seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
        data[i] = (seed / 0x40000000 - 1) * (1 - i / len);
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = freq || 900;
      const gain = ctx.createGain();
      gain.gain.value = vol || 0.2;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start();
    } catch (err) { /* ignore */ }
  }

  return {
    start() {
      if (started) { if (ctx && ctx.state === 'suspended') ctx.resume(); return; }
      started = true;
      if (ensureContext() && ctx.state === 'suspended') ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted() { return muted; },
    setEngine(speedRatio, boosting) {
      if (!ctx || !engineOsc) return;
      try {
        const freq = 55 + speedRatio * 190 + (boosting ? 45 : 0);
        engineOsc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.05);
        engineFilter.frequency.setTargetAtTime(500 + speedRatio * 1400, ctx.currentTime, 0.05);
        engineGain.gain.setTargetAtTime(0.05 + speedRatio * 0.09, ctx.currentTime, 0.08);
        for (let i = 0; i < levels.length; i += 1) {
          const wave = Math.abs(Math.sin((ctx.currentTime * (2 + i * 0.7)) + i));
          levels[i] = Math.min(1, speedRatio * (0.4 + wave * 0.9) + (boosting ? 0.25 : 0));
        }
      } catch (err) { /* ignore */ }
    },
    getLevels() { return levels; },
    beep() { blip(660, 0.12, 'square', 0.12); },
    go() { blip(990, 0.35, 'square', 0.18); },
    click() { blip(1200, 0.05, 'square', 0.08); },
    boost() { blip(300, 0.5, 'sawtooth', 0.16, 1200); noiseBurst(0.4, 0.12, 1600); },
    boostReady() { blip(880, 0.09, 'sine', 0.12); blip(1320, 0.12, 'sine', 0.1); },
    nearMiss() { noiseBurst(0.18, 0.16, 2400); blip(1500, 0.08, 'sine', 0.07); },
    crash() { noiseBurst(0.3, 0.3, 300); blip(120, 0.25, 'sawtooth', 0.2, 50); },
    scrape() { noiseBurst(0.12, 0.12, 3200); },
    shield() { blip(520, 0.15, 'sine', 0.14, 1040); },
    lap() { blip(784, 0.1, 'square', 0.1); blip(1046, 0.16, 'square', 0.1); },
    finish() { blip(523, 0.14, 'square', 0.12); blip(659, 0.14, 'square', 0.12); blip(784, 0.3, 'square', 0.14); },
  };
}
