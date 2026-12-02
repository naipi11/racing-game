// Sunset Coast Grand Prix — shared constants for the whole game.
// A top-down arcade racer: 3 laps around a coastal circuit, 4 cars,
// boost pads, off-track slowdown, live timing and a minimap.

export const VIEW_W = 1280;
export const VIEW_H = 720;

export const WORLD_W = 3600;
export const WORLD_H = 2400;

export const TRACK_HALF = 78; // half the road width, in world pixels
export const RUNOFF = 110; // how far past the road edge a car may run before the wall
export const TOTAL_LAPS = 3;

export const KMH_PER_PX = 0.55; // speed display: px/s -> km/h

// Player physics (arcade, px units).
export const CAR = {
  length: 46,
  width: 24,
  accel: 340,
  brake: 700,
  reverseMax: 170,
  topSpeed: 470,
  boostSpeed: 640,
  boostTime: 1.4,
  grip: 2.9, // steering authority, rad/s at full lock and full speed
  offroadMax: 190,
  drag: 0.35, // per-second speed loss factor while coasting
};

export const AI_TOP_SPEED = [415, 430, 405]; // per rival, px/s

// Race palette — a sunset coastal circuit.
export const PALETTE = {
  grassA: '#3f9e4d',
  grassB: '#379147',
  sand: '#e8cf8f',
  sea: '#1e6f9e',
  asphalt: '#3a3d46',
  asphaltEdge: '#f2f2f2',
  centreDash: '#ffd94d',
  curbRed: '#e33e2b',
  curbWhite: '#f5f5f5',
  boost: '#22d3ee',
  player: '#ff5a1f',
  rivals: ['#2563eb', '#22c55e', '#a855f7'],
  tyre: '#1c1e24',
};

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Deterministic seeded RNG (mulberry32) so screenshot scenes are reproducible. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

export function formatLap(seconds) {
  return formatTime(seconds);
}
