// The coastal circuit: a closed Catmull-Rom loop through hand-placed control
// points, sampled into a dense centreline. The samples drive everything:
// road rendering, lap/progress tracking, the racing line and the AI.
import { PALETTE, TRACK_HALF, WORLD_H, WORLD_W, clamp, mulberry32 } from './config.js';

// Control points, clockwise, y grows downwards. The long bottom straight is
// the start/finish straight; the loop mixes a hairpin, S-curves and sweepers.
export const CONTROL_POINTS = [
  [900, 1960], [1400, 1970], [2000, 1960], [2480, 1900],
  [2880, 1680], [3060, 1280], [2960, 860], [2620, 620],
  [2080, 520], [1520, 470], [1020, 500], [620, 700],
  [480, 1100], [520, 1520], [660, 1780],
];

const SAMPLE_STEP = 8; // world px between centreline samples

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / SAMPLE_STEP));
    for (let s = 0; s < steps; s += 1) {
      const [x, y] = catmullRom(p0, p1, p2, p3, s / steps);
      samples.push({ x, y, angle: 0, curvature: 0 });
    }
  }
  // Heading and curvature per sample (from neighbours).
  const count = samples.length;
  for (let i = 0; i < count; i += 1) {
    const a = samples[(i - 1 + count) % count];
    const b = samples[(i + 1) % count];
    samples[i].angle = Math.atan2(b.y - a.y, b.x - a.x);
  }
  for (let i = 0; i < count; i += 1) {
    const a = samples[(i - 6 + count) % count];
    const b = samples[(i + 6) % count];
    let d = b.angle - a.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    samples[i].curvature = d / dist;
  }
  return samples;
}

export const SAMPLES = buildSamples();
export const TRACK_LENGTH = SAMPLES.length;
export const LAP_METRES = Math.round((TRACK_LENGTH * SAMPLE_STEP) / 46); // ~1px = 1/46 "m" of road

/** Point on the centreline `ahead` samples past `index` (wraps). */
export function sampleAt(index, ahead = 0) {
  return SAMPLES[((index + ahead) % TRACK_LENGTH + TRACK_LENGTH) % TRACK_LENGTH];
}

/** Nearest centreline sample to (x, y), searching near `hint` first. */
export function nearestSample(x, y, hint = 0) {
  const window = 90;
  let best = hint;
  let bestDist = Infinity;
  for (let d = -window; d <= window; d += 1) {
    const i = ((hint + d) % TRACK_LENGTH + TRACK_LENGTH) % TRACK_LENGTH;
    const s = SAMPLES[i];
    const dist = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  // If the local window found nothing close, fall back to a full scan.
  if (bestDist > 320 * 320) {
    for (let i = 0; i < TRACK_LENGTH; i += 1) {
      const s = SAMPLES[i];
      const dist = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
  }
  return { index: best, dist: Math.sqrt(bestDist) };
}

/** Signed lateral offset from the centreline at sample `index` (positive = left of travel). */
export function lateralOffset(x, y, index) {
  const s = SAMPLES[index];
  const dx = x - s.x;
  const dy = y - s.y;
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return dx * nx + dy * ny;
}

/** Target speed for a corner, from the sharpest curvature in the next `look` samples. */
export function cornerSpeed(index, look, topSpeed) {
  let worst = 0;
  for (let i = 0; i < look; i += 1) {
    worst = Math.max(worst, Math.abs(SAMPLES[(index + i) % TRACK_LENGTH].curvature));
  }
  // curvature ~0.0025/px is a hairpin; keep the car near 200 px/s there.
  if (worst <= 0.0004) return topSpeed;
  return clamp(200 / (worst * 1000) * 2.4, 190, topSpeed);
}

// ---- scenery: seeded once, kept off the road ----

function buildScenery() {
  const rng = mulberry32(20261203);
  const trees = [];
  const rocks = [];
  let guard = 0;
  while (trees.length < 90 && guard < 3000) {
    guard += 1;
    const x = 120 + rng() * (WORLD_W - 240);
    const y = 170 + rng() * (WORLD_H - 290); // keep clear of the sea strip (y < 150)
    const { dist } = nearestSample(x, y, 0);
    if (dist < TRACK_HALF + 130) continue;
    trees.push({ x, y, r: 16 + rng() * 14, shade: rng() });
  }
  guard = 0;
  while (rocks.length < 26 && guard < 2000) {
    guard += 1;
    const x = 140 + rng() * (WORLD_W - 280);
    const y = 140 + rng() * (WORLD_H - 280);
    const { dist } = nearestSample(x, y, 0);
    if (dist < TRACK_HALF + 110) continue;
    rocks.push({ x, y, r: 8 + rng() * 10 });
  }
  return { trees, rocks };
}

export const SCENERY = buildScenery();

// Boost pads: sample indices on straights, drawn as cyan chevrons.
export const BOOST_PADS = [Math.floor(TRACK_LENGTH * 0.16), Math.floor(TRACK_LENGTH * 0.52), Math.floor(TRACK_LENGTH * 0.84)];

// Tyre stacks guarding the outside of the three sharpest corners.
export const TYRE_STACKS = (() => {
  const sorted = SAMPLES.map((s, i) => ({ i, c: Math.abs(s.curvature) }))
    .sort((a, b) => b.c - a.c);
  const picked = [];
  for (const cand of sorted) {
    if (picked.every((p) => Math.abs(p - cand.i) > 60)) picked.push(cand.i);
    if (picked.length >= 3) break;
  }
  return picked.map((i) => {
    const s = SAMPLES[i];
    const side = s.curvature > 0 ? 1 : -1;
    const nx = -Math.sin(s.angle) * side;
    const ny = Math.cos(s.angle) * side;
    return { x: s.x + nx * (TRACK_HALF + 46), y: s.y + ny * (TRACK_HALF + 46) };
  });
})();

// Grandstand + pit building beside the start straight (south side).
export const GRANDSTAND = { x: 1450, y: 2140, w: 420, h: 70 };
export const SEA = { x: 0, y: 0, w: WORLD_W, h: 150 }; // a strip of coast along the top
export { PALETTE };
