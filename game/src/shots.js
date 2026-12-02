// Screenshot scenes behind ?shot=start|play|end. Each one plays the real race
// forward from a fresh grid for a fixed number of steps, every car driven by
// the AI, so the frame is what a real race looks like and the same seed
// always gives the same frame.
import { AI_TOP_SPEED, CAR, TOTAL_LAPS } from './config.js';
import { driveAI, makeDriver } from './ai.js';
import { CAR_NAMES, makeCar, placeOnGrid, rankCars, stepCar } from './physics.js';
import { PALETTE, mulberry32 } from './config.js';
import { SCREEN_FINISH, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const STEP = 1 / 60;
const START_SECONDS = 2.5; // title shot: cars on the grid, lights about to go
const PLAY_SECONDS = 34; // mid-race: lap 2, pack spread through the corners
const END_LIMIT_SECONDS = 400;

function freshRace(seed) {
  const rng = mulberry32(seed);
  const cars = [
    makeCar(0, true, PALETTE.player, CAR_NAMES[0], CAR.topSpeed),
    ...PALETTE.rivals.map((color, i) => makeCar(i + 1, false, color, CAR_NAMES[i + 1], AI_TOP_SPEED[i])),
  ];
  const drivers = [
    makeDriver(-20, 0.85),
    makeDriver(26, 0.7),
    makeDriver(-6, 0.55),
    makeDriver(34, 0.62),
  ];
  cars.forEach((car, i) => placeOnGrid(car, i));
  return { cars, drivers, rng, clock: 0 };
}

function simulate(state, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    state.clock += STEP;
    for (let c = 0; c < state.cars.length; c += 1) {
      const car = state.cars[c];
      const input = driveAI(car, state.drivers[c], STEP, state.rng);
      stepCar(car, input, STEP, state.clock);
    }
    for (let a = 0; a < state.cars.length; a += 1) {
      for (let b = a + 1; b < state.cars.length; b += 1) {
        // Keep the pack honest: cars bump, they do not pass through each other.
        const dx = state.cars[b].x - state.cars[a].x;
        const dy = state.cars[b].y - state.cars[a].y;
        if (dx * dx + dy * dy < 44 * 44) {
          const dist = Math.hypot(dx, dy) || 1;
          const push = (44 - dist) / 2;
          const ux = dx / dist;
          const uy = dy / dist;
          state.cars[a].x -= ux * push;
          state.cars[a].y -= uy * push;
          state.cars[b].x += ux * push;
          state.cars[b].y += uy * push;
        }
      }
    }
    rankCars(state.cars);
  }
}

/**
 * Build the staged state for a shot name and return the screen to draw.
 * The returned state is a plain race state the renderer already understands.
 */
export function stageShot(name, seed) {
  const race = freshRace(seed);
  if (name !== 'play' && name !== 'end') {
    simulate(race, START_SECONDS);
    return {
      screen: SCREEN_TITLE,
      cars: race.cars,
      clock: 0,
      time: 0,
      lapFlash: 0,
      countdown: 3,
      paused: false,
      bestEver: null,
      results: [],
    };
  }
  if (name === 'play') {
    simulate(race, PLAY_SECONDS);
    const player = race.cars[0];
    return {
      screen: SCREEN_PLAY,
      cars: race.cars,
      clock: race.clock,
      time: race.clock,
      lapFlash: player.lap > 1 ? 0.9 : 0,
      countdown: 0,
      paused: false,
      bestEver: player.bestLap,
      results: [],
    };
  }
  // end: race until the player finishes, or the limit.
  let finished = false;
  for (let i = 0; i < END_LIMIT_SECONDS / STEP && !finished; i += 1) {
    race.clock += STEP;
    for (let c = 0; c < race.cars.length; c += 1) {
      const car = race.cars[c];
      const input = driveAI(car, race.drivers[c], STEP, race.rng);
      const events = stepCar(car, input, STEP, race.clock);
      if (car.isPlayer && events.includes('finish')) finished = true;
    }
    rankCars(race.cars);
  }
  const order = rankCars(race.cars);
  return {
    screen: SCREEN_FINISH,
    cars: race.cars,
    clock: race.clock,
    time: race.clock,
    lapFlash: 0,
    countdown: 0,
    paused: false,
    bestEver: race.cars[0].bestLap,
    results: order,
  };
}

export { TOTAL_LAPS };
