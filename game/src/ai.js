// AI drivers: follow the racing line with a personal lateral offset, brake for
// corners, and make small mistakes. The same driver steers the player car in
// the screenshot scenes, so the staged frames show a real race.
import { sampleAt } from './track.js';
import { angleDiff, clamp } from './config.js';
import { aiTargetSpeed } from './physics.js';

export function makeDriver(offset, aggression) {
  return {
    offset, // lateral offset from the centreline, px
    aggression, // 0..1, higher = later braking, faster in corners
    wobble: 0,
    wobbleTarget: 0,
    wobbleTimer: 0,
  };
}

/** Steer + throttle for `car` this frame. `dt` seconds, `rng` for mistakes. */
export function driveAI(car, driver, dt, rng) {
  // Look ahead further the faster we go.
  const look = Math.floor(10 + Math.abs(car.speed) * 0.055);
  const target = sampleAt(car.sample, look);
  const nx = -Math.sin(target.angle);
  const ny = Math.cos(target.angle);
  let tx = target.x + nx * driver.offset;
  let ty = target.y + ny * driver.offset;

  // Wobble: drift the aim point a little, like a human correcting.
  driver.wobbleTimer -= dt;
  if (driver.wobbleTimer <= 0) {
    driver.wobbleTarget = (rng() - 0.5) * 26;
    driver.wobbleTimer = 0.5 + rng() * 1.1;
  }
  driver.wobble += (driver.wobbleTarget - driver.wobble) * Math.min(1, dt * 2);
  tx += nx * driver.wobble;
  ty += ny * driver.wobble;

  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const diff = angleDiff(car.angle, wantAngle);
  const steer = clamp(diff * 2.4, -1, 1);

  // Brake for the corner ahead; aggression sets how late.
  const wantSpeed = aiTargetSpeed(car) * (0.92 + driver.aggression * 0.12);
  let throttle = 1;
  if (car.speed > wantSpeed) throttle = car.speed > wantSpeed + 60 ? -0.9 : 0;
  if (Math.abs(diff) > 1.1 && car.speed > 120) throttle = -0.7; // spun around: brake

  return { throttle, steer };
}
