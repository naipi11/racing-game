// Sunset Coast Grand Prix — game loop, input and race flow.
// Title -> countdown -> race (3 laps, 4 cars) -> results -> race again.
// ?shot=start|play|end renders a staged frame of the real race instead.
import { AI_TOP_SPEED, CAR, PALETTE, TOTAL_LAPS, VIEW_H, VIEW_W, mulberry32 } from './config.js';
import { driveAI, makeDriver } from './ai.js';
import { makeAudio } from './audio.js';
import { CAR_NAMES, collideCars, makeCar, placeOnGrid, rankCars, stepCar } from './physics.js';
import { SCREEN_COUNTDOWN, SCREEN_FINISH, SCREEN_PLAY, SCREEN_TITLE, render } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const audio = makeAudio();
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || '1') || 1;

const state = {
  screen: SCREEN_TITLE,
  cars: [],
  drivers: [],
  clock: 0,
  time: 0,
  countdown: 3,
  lapFlash: 0,
  paused: false,
  bestEver: null,
  results: [],
  rng: mulberry32(seed),
};

const keys = new Set();
let countdownBeeped = 3;

function freshGrid() {
  state.cars = [
    makeCar(0, true, PALETTE.player, CAR_NAMES[0], CAR.topSpeed),
    ...PALETTE.rivals.map((color, i) => makeCar(i + 1, false, color, CAR_NAMES[i + 1], AI_TOP_SPEED[i])),
  ];
  state.drivers = [
    makeDriver(-20, 0.85),
    makeDriver(26, 0.7),
    makeDriver(-6, 0.55),
    makeDriver(34, 0.62),
  ];
  state.cars.forEach((car, i) => placeOnGrid(car, i));
  state.clock = 0;
  state.lapFlash = 0;
  state.results = [];
  rankCars(state.cars);
}

function startCountdown() {
  freshGrid();
  state.screen = SCREEN_COUNTDOWN;
  state.countdown = 3;
  countdownBeeped = 3;
  audio.unlock();
}

function startRace() {
  state.screen = SCREEN_PLAY;
  audio.countdown(true);
}

function finishRace() {
  state.screen = SCREEN_FINISH;
  state.results = rankCars(state.cars);
  audio.finish();
  audio.stopEngine();
  const player = state.cars[0];
  if (player.bestLap !== null && (state.bestEver === null || player.bestLap < state.bestEver)) {
    state.bestEver = player.bestLap;
  }
}

function playerInput() {
  const up = keys.has('KeyW') || keys.has('ArrowUp');
  const down = keys.has('KeyS') || keys.has('ArrowDown');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  return {
    throttle: up ? 1 : down ? -1 : 0,
    steer: (left ? -1 : 0) + (right ? 1 : 0),
  };
}

function step(dt) {
  state.time += dt;
  if (state.paused) return;
  if (state.screen === SCREEN_COUNTDOWN) {
    const before = state.countdown;
    state.countdown -= dt;
    const whole = Math.ceil(state.countdown);
    if (whole < countdownBeeped && whole >= 1) {
      countdownBeeped = whole;
      audio.countdown(false);
    }
    if (before > 0 && state.countdown <= 0) startRace();
    // Cars hold on the grid; rivals rev but do not move.
    return;
  }
  if (state.screen !== SCREEN_PLAY) return;

  state.clock += dt;
  if (state.lapFlash > 0) state.lapFlash -= dt * 0.8;

  const player = state.cars[0];
  const prevLap = player.lap;
  const input = playerInput();
  const events = stepCar(player, input, dt, state.clock);
  if (events.includes('lap') && !player.finished) {
    state.lapFlash = 1.6;
    audio.lap();
  }
  if (events.includes('boost')) audio.boost();
  if (events.includes('finish')) finishRace();

  for (let c = 1; c < state.cars.length; c += 1) {
    const car = state.cars[c];
    const ai = driveAI(car, state.drivers[c], dt, state.rng);
    stepCar(car, ai, dt, state.clock);
  }
  for (let a = 0; a < state.cars.length; a += 1) {
    for (let b = a + 1; b < state.cars.length; b += 1) {
      collideCars(state.cars[a], state.cars[b]);
    }
  }
  rankCars(state.cars);
  if (player.lap !== prevLap && !player.finished) state.lapFlash = 1.6;

  const speedRatio = Math.abs(player.speed) / CAR.topSpeed;
  audio.setEngine(speedRatio, player.boost > 0);
  player.raceTime = state.clock;
}

// ---- input ----

window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  if (event.repeat) return;
  keys.add(event.code);
  audio.unlock();
  if (event.code === 'Enter' || event.code === 'Space') {
    if (state.screen === SCREEN_TITLE) startCountdown();
    else if (state.screen === SCREEN_FINISH) startCountdown();
  }
  if (event.code === 'KeyR' && (state.screen === SCREEN_PLAY || state.screen === SCREEN_FINISH)) {
    startCountdown();
  }
  if (event.code === 'KeyM') audio.toggleMute();
  if (event.code === 'KeyP' && state.screen === SCREEN_PLAY) {
    state.paused = !state.paused;
    if (state.paused) audio.stopEngine();
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
canvas.addEventListener('mousedown', () => {
  audio.unlock();
  if (state.screen === SCREEN_TITLE) startCountdown();
  else if (state.screen === SCREEN_FINISH) startCountdown();
});
window.addEventListener('blur', () => keys.clear());

// ---- boot ----

if (shotName) {
  // Screenshot mode: stage one deterministic frame of the real race.
  const staged = stageShot(shotName, seed);
  Object.assign(state, staged);
  render(ctx, state);
  document.title = `Sunset Coast Grand Prix — shot ${shotName}`;
  window.__shotReady = true;
} else {
  freshGrid();
  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    step(dt);
    render(ctx, state);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
