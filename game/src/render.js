// All drawing: the coastal circuit, the cars, and the HUD (lap, speed, time,
// position, minimap). Canvas 2D only, system fonts, no external assets.
import {
  BOOST_PADS, GRANDSTAND, SAMPLES, SCENERY, SEA, TRACK_LENGTH, TYRE_STACKS,
  lateralOffset, sampleAt,
} from './track.js';
import { CAR, KMH_PER_PX, PALETTE, TOTAL_LAPS, TRACK_HALF, VIEW_H, VIEW_W, WORLD_H, WORLD_W, clamp, formatTime, mulberry32 } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_FINISH = 'finish';

// Mow stripes: deterministic diagonal bands across the grass.
const STRIPES = (() => {
  const rng = mulberry32(77);
  const list = [];
  for (let i = 0; i < 26; i += 1) {
    list.push({ x: rng() * WORLD_W, y: rng() * WORLD_H, r: 180 + rng() * 320, a: rng() * Math.PI });
  }
  return list;
})();

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = `rgba(10, 12, 20, ${alpha})`;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color, weight = 700, align = 'left', font = 'system-ui, sans-serif') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

// ---- world ----

function drawTrack(ctx) {
  // Road body.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  SAMPLES.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
  ctx.closePath();
  ctx.strokeStyle = '#26282f';
  ctx.lineWidth = TRACK_HALF * 2 + 12;
  ctx.stroke();
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = TRACK_HALF * 2;
  ctx.stroke();

  // Edge lines (offset polylines at both road edges).
  for (const side of [-1, 1]) {
    ctx.beginPath();
    SAMPLES.forEach((s, i) => {
      const nx = -Math.sin(s.angle) * side;
      const ny = Math.cos(s.angle) * side;
      const px = s.x + nx * (TRACK_HALF - 4);
      const py = s.y + ny * (TRACK_HALF - 4);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = PALETTE.asphaltEdge;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Centre dashes.
  ctx.beginPath();
  SAMPLES.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
  ctx.closePath();
  ctx.setLineDash([30, 34]);
  ctx.strokeStyle = PALETTE.centreDash;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.setLineDash([]);

  // Red/white curbs on the sharp corners.
  for (let i = 0; i < TRACK_LENGTH; i += 3) {
    const s = SAMPLES[i];
    if (Math.abs(s.curvature) < 0.0011) continue;
    const seg = Math.floor(i / 3) % 2 === 0 ? PALETTE.curbRed : PALETTE.curbWhite;
    for (const side of [-1, 1]) {
      const nx = -Math.sin(s.angle) * side;
      const ny = Math.cos(s.angle) * side;
      const ax = s.x + nx * (TRACK_HALF - 2);
      const ay = s.y + ny * (TRACK_HALF - 2);
      const bx = s.x + nx * (TRACK_HALF + 12);
      const by = s.y + ny * (TRACK_HALF + 12);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.strokeStyle = seg;
      ctx.lineWidth = 7;
      ctx.stroke();
    }
  }

  // Start/finish chequered line at sample 0.
  const s0 = SAMPLES[0];
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(s0.angle + Math.PI / 2);
  const cell = 13;
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 12; col += 1) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#111111' : '#ffffff';
      ctx.fillRect(-78 + col * cell, -13 + row * cell, cell, cell);
    }
  }
  ctx.restore();

  // Boost pads: cyan chevrons on the straights, three across the road.
  for (const pad of BOOST_PADS) {
    const s = sampleAt(pad);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    for (const off of [-44, 0, 44]) {
      ctx.beginPath();
      ctx.moveTo(-16, off - 16);
      ctx.lineTo(0, off);
      ctx.lineTo(-16, off + 16);
      ctx.lineTo(-16, off + 7);
      ctx.lineTo(-7, off);
      ctx.lineTo(-16, off - 7);
      ctx.closePath();
      ctx.fillStyle = PALETTE.boost;
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawScenery(ctx) {
  // Sea strip along the north edge + sand beach.
  ctx.fillStyle = PALETTE.sea;
  ctx.fillRect(SEA.x, SEA.y, SEA.w, SEA.h);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 5; i += 1) {
    const y = 28 + i * 26;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_W; x += 60) {
      const yy = y + Math.sin(x / 170 + i * 2.1) * 6;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  ctx.fillStyle = PALETTE.sand;
  ctx.fillRect(0, 150, WORLD_W, 26);

  // Grandstand + pit building beside the start straight.
  ctx.fillStyle = '#20242e';
  roundRect(ctx, GRANDSTAND.x, GRANDSTAND.y, GRANDSTAND.w, GRANDSTAND.h, 8);
  ctx.fill();
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(GRANDSTAND.x, GRANDSTAND.y, GRANDSTAND.w, 10);
  const rng = mulberry32(5);
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 26; c += 1) {
      ctx.fillStyle = ['#ff5a1f', '#ffd94d', '#22d3ee', '#f5f5f5'][Math.floor(rng() * 4)];
      ctx.beginPath();
      ctx.arc(GRANDSTAND.x + 14 + c * 15.5, GRANDSTAND.y + 24 + r * 14, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  text(ctx, 'SUNSET COAST', GRANDSTAND.x + GRANDSTAND.w / 2, GRANDSTAND.y + GRANDSTAND.h - 6, 13, '#ffffff', 800, 'center');

  // Tyre stacks at the sharp corners.
  for (const t of TYRE_STACKS) {
    for (const [dx, dy] of [[-12, -8], [10, -10], [0, 12]]) {
      ctx.fillStyle = PALETTE.tyre;
      ctx.beginPath();
      ctx.arc(t.x + dx, t.y + dy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3a3d46';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // Rocks, then trees.
  for (const rock of SCENERY.rocks) {
    ctx.fillStyle = '#8d97a5';
    ctx.beginPath();
    ctx.arc(rock.x, rock.y, rock.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#aab4c0';
    ctx.beginPath();
    ctx.arc(rock.x - rock.r * 0.25, rock.y - rock.r * 0.25, rock.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const tree of SCENERY.trees) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.arc(tree.x + 4, tree.y + 5, tree.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = tree.shade > 0.5 ? '#2b7a35' : '#2f8f3a';
    ctx.beginPath();
    ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3cb34a';
    ctx.beginPath();
    ctx.arc(tree.x - tree.r * 0.25, tree.y - tree.r * 0.25, tree.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(3, 5, 26, 15, car.angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(car.angle);
  const L = CAR.length;
  const W = CAR.width;
  // Wheels.
  ctx.fillStyle = '#111214';
  for (const [wx, wy] of [[-L * 0.32, -W / 2 - 2], [L * 0.32, -W / 2 - 2], [-L * 0.32, W / 2 - 2], [L * 0.32, W / 2 - 2]]) {
    roundRect(ctx, wx - 7, wy, 14, 6, 2);
    ctx.fill();
  }
  // Body: tapered nose.
  ctx.beginPath();
  ctx.moveTo(-L / 2 + 4, -W / 2);
  ctx.lineTo(L / 2 - 12, -W / 2);
  ctx.quadraticCurveTo(L / 2, -W / 2 + 2, L / 2, 0);
  ctx.quadraticCurveTo(L / 2, W / 2 - 2, L / 2 - 12, W / 2);
  ctx.lineTo(-L / 2 + 4, W / 2);
  ctx.quadraticCurveTo(-L / 2 - 2, W / 2, -L / 2 - 2, W / 2 - 6);
  ctx.lineTo(-L / 2 - 2, -W / 2 + 6);
  ctx.quadraticCurveTo(-L / 2 - 2, -W / 2, -L / 2 + 4, -W / 2);
  ctx.closePath();
  ctx.fillStyle = car.color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Centre stripe on the player car.
  if (car.isPlayer) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(-L / 2 + 2, -3, L - 10, 6);
  }
  // Windshield + roof + spoiler.
  ctx.fillStyle = '#16202e';
  roundRect(ctx, 2, -W / 2 + 4, 12, W - 8, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, -12, -W / 2 + 4, 10, W - 8, 3);
  ctx.fill();
  ctx.fillStyle = '#111214';
  ctx.fillRect(-L / 2 - 4, -W / 2 - 1, 5, W + 2);
  // Headlights.
  ctx.fillStyle = '#fff7ae';
  ctx.beginPath();
  ctx.arc(L / 2 - 2, -W / 2 + 5, 2.5, 0, Math.PI * 2);
  ctx.arc(L / 2 - 2, W / 2 - 5, 2.5, 0, Math.PI * 2);
  ctx.fill();
  // Boost flame.
  if (car.boost > 0) {
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.moveTo(-L / 2 - 4, -6);
    ctx.lineTo(-L / 2 - 16 - Math.random() * 8, 0);
    ctx.lineTo(-L / 2 - 4, 6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ---- HUD ----

function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

function drawMinimap(ctx, cars) {
  const mw = 216;
  const mh = 144;
  const x0 = 18;
  const y0 = VIEW_H - mh - 18;
  panel(ctx, x0, y0, mw, mh, 0.66);
  const sx = (mw - 24) / WORLD_W;
  const sy = (mh - 24) / WORLD_H;
  const ox = x0 + 12;
  const oy = y0 + 12;
  ctx.beginPath();
  SAMPLES.forEach((s, i) => {
    const px = ox + s.x * sx;
    const py = oy + s.y * sy;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#3a3d46';
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const car of cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * sx, oy + car.y * sy, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  text(ctx, 'TRACK MAP', x0 + mw / 2, y0 + mh - 6, 10, 'rgba(255,255,255,0.75)', 700, 'center');
}

function drawHud(ctx, state) {
  const player = state.cars[0];
  const speedKmh = Math.round(Math.abs(player.speed) * KMH_PER_PX);

  // Lap counter, top-left.
  panel(ctx, 18, 16, 190, 74);
  text(ctx, `LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 34, 50, 30, '#ffffff', 800);
  text(ctx, player.finished ? 'FINISHED' : `BEST ${formatTime(player.bestLap)}`, 34, 76, 14, '#ffd94d', 700);

  // Race clock, top-centre.
  panel(ctx, VIEW_W / 2 - 130, 16, 260, 74);
  text(ctx, formatTime(state.clock), VIEW_W / 2, 52, 30, '#ffffff', 800, 'center');
  text(ctx, state.screen === SCREEN_COUNTDOWN ? 'GET READY' : `LAST ${formatTime(player.lastLap)}`, VIEW_W / 2, 76, 14, '#9be8ff', 700, 'center');

  // Position badge, top-right.
  const posColor = player.position === 1 ? '#ffd94d' : player.position === 2 ? '#cfd6dd' : player.position === 3 ? '#e09a5f' : '#ffffff';
  panel(ctx, VIEW_W - 208, 16, 190, 74);
  text(ctx, ordinal(player.position), VIEW_W - 113, 52, 32, posColor, 800, 'center');
  text(ctx, 'POSITION', VIEW_W - 113, 76, 13, 'rgba(255,255,255,0.8)', 700, 'center');

  // Speed, bottom-right.
  panel(ctx, VIEW_W - 228, VIEW_H - 108, 210, 90);
  text(ctx, `${speedKmh}`, VIEW_W - 118, VIEW_H - 44, 46, player.boost > 0 ? '#22d3ee' : '#ffffff', 800, 'center');
  text(ctx, 'km/h', VIEW_W - 118, VIEW_H - 26, 14, 'rgba(255,255,255,0.8)', 700, 'center');
  if (player.boost > 0) text(ctx, 'BOOST!', VIEW_W - 118, VIEW_H - 118, 16, '#22d3ee', 800, 'center');
  else if (player.offroad) text(ctx, 'OFF TRACK — SLOW', VIEW_W - 118, VIEW_H - 118, 15, '#ff8a5c', 800, 'center');

  drawMinimap(ctx, state.cars);

  // Controls hint during the first seconds.
  if (state.clock < 6 && state.screen === SCREEN_PLAY) {
    text(ctx, 'W / ↑ accelerate · S / ↓ brake · A D / ← → steer · M mute · P pause', VIEW_W / 2, VIEW_H - 24, 14, 'rgba(255,255,255,0.9)', 600, 'center');
  }

  // Lap banner.
  if (state.lapFlash > 0) {
    const a = clamp(state.lapFlash, 0, 1);
    ctx.globalAlpha = a;
    text(ctx, player.finished ? 'FINISH!' : `LAP ${Math.min(player.lap, TOTAL_LAPS)}`, VIEW_W / 2, 240, 64, '#ffffff', 800, 'center');
    ctx.globalAlpha = 1;
  }

  // Countdown.
  if (state.screen === SCREEN_COUNTDOWN) {
    const label = state.countdown > 0.5 ? String(Math.ceil(state.countdown)) : 'GO!';
    text(ctx, label, VIEW_W / 2, VIEW_H / 2 + 30, 120, state.countdown > 0.5 ? '#ffd94d' : '#22d3ee', 800, 'center');
  }
}

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(8, 10, 18, 0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 330, 92, 660, 250, 0.82);
  text(ctx, 'SUNSET COAST', VIEW_W / 2, 168, 58, '#ffd94d', 800, 'center');
  text(ctx, 'GRAND PRIX', VIEW_W / 2, 228, 58, '#ffffff', 800, 'center');
  text(ctx, '3 laps · 4 cars · one coastal circuit — beat the field, chase your best lap', VIEW_W / 2, 272, 16, '#cfe8ff', 600, 'center');
  text(ctx, 'W / ↑  accelerate      S / ↓  brake      A D / ← →  steer      R  restart', VIEW_W / 2, 312, 15, 'rgba(255,255,255,0.85)', 600, 'center');
  const blink = Math.floor(state.time * 2) % 2 === 0;
  if (blink) text(ctx, 'PRESS ENTER OR CLICK TO RACE', VIEW_W / 2, 420, 24, '#22d3ee', 800, 'center');
  if (state.bestEver !== null) {
    text(ctx, `BEST LAP THIS SESSION  ${formatTime(state.bestEver)}`, VIEW_W / 2, 470, 16, '#ffd94d', 700, 'center');
  }
  text(ctx, 'Cyan chevrons are boost pads · stay on the asphalt, the grass is slow', VIEW_W / 2, 520, 14, 'rgba(255,255,255,0.75)', 600, 'center');
}

function drawFinish(ctx, state) {
  ctx.fillStyle = 'rgba(8, 10, 18, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const order = state.results;
  const player = state.cars[0];
  panel(ctx, VIEW_W / 2 - 300, 96, 600, 420, 0.88);
  text(ctx, player.position === 1 ? 'YOU WIN!' : 'RACE COMPLETE', VIEW_W / 2, 160, 44, player.position === 1 ? '#ffd94d' : '#ffffff', 800, 'center');
  text(ctx, `You finished ${ordinal(player.position)} · ${formatTime(player.finishTime ?? player.raceTime)}`, VIEW_W / 2, 196, 17, '#cfe8ff', 600, 'center');
  const yStart = 240;
  order.forEach((car, i) => {
    const y = yStart + i * 44;
    const time = car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
    text(ctx, ordinal(i + 1), VIEW_W / 2 - 250, y, 20, i === 0 ? '#ffd94d' : '#ffffff', 800);
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(VIEW_W / 2 - 196, y - 7, 8, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, car.name, VIEW_W / 2 - 178, y, 20, '#ffffff', 700);
    text(ctx, car.bestLap !== null ? `BEST ${formatTime(car.bestLap)}` : '', VIEW_W / 2 + 30, y, 15, '#ffd94d', 600);
    text(ctx, time, VIEW_W / 2 + 250, y, 18, '#ffffff', 700, 'right');
  });
  const blink = Math.floor(state.time * 2) % 2 === 0;
  if (blink) text(ctx, 'PRESS R OR CLICK TO RACE AGAIN', VIEW_W / 2, 480, 20, '#22d3ee', 800, 'center');
}

// ---- camera + frame ----

export function cameraFor(state) {
  if (state.screen === SCREEN_TITLE) {
    // Whole circuit on screen for the title.
    const scale = Math.min(VIEW_W / (WORLD_W + 120), VIEW_H / (WORLD_H + 120));
    return { x: WORLD_W / 2, y: WORLD_H / 2, scale };
  }
  const player = state.cars[0];
  const scale = 1;
  const halfW = VIEW_W / 2 / scale;
  const halfH = VIEW_H / 2 / scale;
  return {
    x: clamp(player.x, halfW, WORLD_W - halfW),
    y: clamp(player.y, halfH, WORLD_H - halfH),
    scale,
  };
}

export function render(ctx, state) {
  const cam = cameraFor(state);
  ctx.fillStyle = PALETTE.grassA;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  // Mow stripes.
  ctx.fillStyle = PALETTE.grassB;
  ctx.globalAlpha = 0.35;
  for (const s of STRIPES) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.a);
    ctx.fillRect(-s.r, -40, s.r * 2, 80);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  drawScenery(ctx);
  drawTrack(ctx);
  // Cars: rivals first, player last so it reads on top.
  for (let i = state.cars.length - 1; i >= 1; i -= 1) drawCar(ctx, state.cars[i]);
  drawCar(ctx, state.cars[0]);
  ctx.restore();

  if (state.screen === SCREEN_TITLE) drawTitle(ctx, state);
  else if (state.screen === SCREEN_FINISH) {
    drawHud(ctx, state);
    drawFinish(ctx, state);
  } else {
    drawHud(ctx, state);
  }
  if (state.paused) {
    ctx.fillStyle = 'rgba(8, 10, 18, 0.6)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2, 64, '#ffffff', 800, 'center');
    text(ctx, 'Press P to resume', VIEW_W / 2, VIEW_H / 2 + 48, 18, '#cfe8ff', 600, 'center');
  }
}
