// Car physics + race state: one car, player or AI. Pure simulation, no drawing.
import { BOOST_PADS, TRACK_LENGTH, cornerSpeed, lateralOffset, nearestSample, sampleAt } from './track.js';
import { CAR, RUNOFF, TOTAL_LAPS, TRACK_HALF, angleDiff, clamp } from './config.js';

export const CAR_NAMES = ['YOU', 'AZURE', 'VERDE', 'VIOLET'];

export function makeCar(index, isPlayer, color, name, topSpeed) {
  return {
    index,
    isPlayer,
    color,
    name,
    topSpeed,
    x: 0,
    y: 0,
    angle: 0,
    speed: 0,
    sample: 0,
    offroad: false,
    boost: 0,
    lap: 1,
    lapStart: 0,
    lastLap: null,
    bestLap: null,
    raceTime: 0,
    finished: false,
    finishTime: null,
    position: index + 1,
    checkpoints: [false, false, false],
    padCooldown: 0,
    finishedLapTimes: [],
  };
}

/** Put a car on the starting grid: two rows behind the finish line. */
export function placeOnGrid(car, slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const s = sampleAt(0, -26 - row * 16);
  const side = col === 0 ? -34 : 34;
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  car.x = s.x + nx * side;
  car.y = s.y + ny * side;
  car.angle = s.angle;
  car.speed = 0;
  car.sample = TRACK_LENGTH - 26 - row * 16;
  car.lap = 1;
  car.checkpoints = [false, false, false];
}

/**
 * Step one car. `input` is { throttle: -1..1, steer: -1..1 } for the player,
 * or a driver object { throttle, steer } from the AI. Returns events.
 */
export function stepCar(car, input, dt, raceClock) {
  const events = [];
  const maxSpeed = car.boost > 0 ? CAR.boostSpeed : car.topSpeed;
  const capped = car.offroad ? Math.min(maxSpeed, CAR.offroadMax) : maxSpeed;

  if (input.throttle > 0) {
    car.speed += CAR.accel * input.throttle * dt;
  } else if (input.throttle < 0) {
    if (car.speed > 5) car.speed -= CAR.brake * dt;
    else car.speed = Math.max(car.speed + CAR.accel * 0.55 * input.throttle * dt, -CAR.reverseMax);
  } else {
    car.speed -= car.speed * CAR.drag * dt;
    if (Math.abs(car.speed) < 4) car.speed = 0;
  }
  car.speed = clamp(car.speed, -CAR.reverseMax, capped);

  const steerAuthority = clamp(Math.abs(car.speed) / 120, 0, 1) * (1 - clamp(Math.abs(car.speed) / 900, 0, 0.45));
  car.angle += input.steer * CAR.grip * steerAuthority * Math.sign(car.speed || 1) * dt;

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;

  // Track position, off-road and the wall.
  const near = nearestSample(car.x, car.y, car.sample);
  car.sample = near.index;
  const lat = lateralOffset(car.x, car.y, car.sample);
  car.offroad = Math.abs(lat) > TRACK_HALF + 6;
  if (Math.abs(lat) > TRACK_HALF + RUNOFF) {
    // Soft wall: push back onto the runoff and scrub speed.
    const s = sampleAt(car.sample);
    const nx = -Math.sin(s.angle);
    const ny = Math.cos(s.angle);
    const over = Math.abs(lat) - (TRACK_HALF + RUNOFF);
    const sign = lat > 0 ? 1 : -1;
    car.x -= nx * sign * over;
    car.y -= ny * sign * over;
    car.speed *= 0.55;
    if (car.isPlayer) events.push('wall');
  }

  // Boost pads.
  if (car.padCooldown > 0) car.padCooldown -= dt;
  if (car.padCooldown <= 0) {
    for (const pad of BOOST_PADS) {
      if (Math.abs(car.sample - pad) < 4 || Math.abs(car.sample - pad) > TRACK_LENGTH - 4) {
        car.boost = CAR.boostTime;
        car.padCooldown = 2;
        events.push('boost');
        break;
      }
    }
  }
  if (car.boost > 0) car.boost -= dt;

  // Checkpoints at 25 / 50 / 75 percent, then the line.
  const quarter = Math.floor(TRACK_LENGTH / 4);
  for (let q = 0; q < 3; q += 1) {
    const mark = quarter * (q + 1);
    if (!car.checkpoints[q] && car.sample >= mark - 12 && car.sample < mark + 120) {
      car.checkpoints[q] = true;
    }
  }
  if (car.sample < 60 && car.checkpoints.every(Boolean) && car.lap <= TOTAL_LAPS) {
    const lapTime = raceClock - car.lapStart;
    car.finishedLapTimes.push(lapTime);
    car.lastLap = lapTime;
    if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lap += 1;
    car.lapStart = raceClock;
    car.checkpoints = [false, false, false];
    events.push('lap');
    if (car.lap > TOTAL_LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = raceClock;
      events.push('finish');
    }
  }
  return events;
}

/** Push two overlapping cars apart and trade a little speed. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = 44;
  if (dist >= min || dist === 0) return false;
  const push = (min - dist) / 2;
  const ux = dx / dist;
  const uy = dy / dist;
  a.x -= ux * push;
  a.y -= uy * push;
  b.x += ux * push;
  b.y += uy * push;
  const avg = (a.speed + b.speed) / 2;
  a.speed = avg * 0.92;
  b.speed = avg * 0.92;
  return true;
}

/** Rank cars by lap, then progress along the lap. */
export function rankCars(cars) {
  const order = [...cars].sort((a, b) => {
    const lapDiff = (b.finished ? TOTAL_LAPS + 1 : b.lap) - (a.finished ? TOTAL_LAPS + 1 : a.lap);
    if (lapDiff !== 0) return lapDiff;
    if (a.finished && b.finished) return (a.finishTime ?? 0) - (b.finishTime ?? 0);
    return b.sample - a.sample;
  });
  order.forEach((car, i) => {
    car.position = i + 1;
  });
  return order;
}

/** Corner-aware target speed for an AI driver at its current sample. */
export function aiTargetSpeed(car) {
  return cornerSpeed(car.sample, 26, car.topSpeed);
}
