// Seeded PRNG (mulberry32) with separate streams so track, AI and effects never steal each other's rolls.
// Simulation consumes rolls only, in a stable order. Render and audio never touch these.

export function makeRng(seed) {
  let state = seed >>> 0;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(min, max) {
      return min + this.next() * (max - min);
    },
    int(min, max) {
      return Math.floor(this.range(min, max + 1));
    },
    pick(list) {
      return list[Math.floor(this.next() * list.length)];
    },
    state() {
      return state;
    },
  };
}

export function makeStreams(seed) {
  const base = seed >>> 0;
  return {
    track: makeRng(base ^ 0x9e3779b9),
    ai: makeRng(base ^ 0x85ebca6b),
    effects: makeRng(base ^ 0xc2b2ae35),
  };
}

export function hashState(values) {
  let h = 2166136261;
  for (let i = 0; i < values.length; i += 1) {
    const v = Math.round(values[i] * 1000) | 0;
    h ^= v & 0xff;
    h = Math.imul(h, 16777619);
    h ^= (v >> 8) & 0xff;
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
