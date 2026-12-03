// One car: its body, its speed, and how it moves. Physics is a simple
// arcade model with a velocity vector, so a handbrake drift really does
// slide the tail out instead of just turning the nose faster.
//
// A car has a heading (where the nose points) and a velocity (where it is
// actually going). Grip pulls the velocity back toward the heading every
// step; the handbrake loosens that pull, so the car slides. Off the asphalt
// the grip falls further and drag rises; a wall stops the slide with sparks.
import { PLAYER_TUNE, RUBBER_BAND } from './config.js';
import { headingAt, nearestOnTrack, pointAt, sampleDelta, wrapIndex } from './track.js';

export const CAR_LENGTH = 24;
export const CAR_WIDTH = 13;
const WALL_MARGIN = 12;

/** A fresh car on the grid: `gridBack` px behind the line, `lane` px across it. */
export function createCar(profile, gridBack, lane, track) {
  const start = pointAt(track, 0);
  const heading = headingAt(track, 0);
  const back = gridBack;
  const x = start[0] - Math.cos(heading) * back - Math.sin(heading) * lane;
  const y = start[1] - Math.sin(heading) * back + Math.cos(heading) * lane;
  return {
    profile,
    x, y, heading,
    vx: 0, vy: 0,
    speed: 0,
    sample: 0,
    unwrapped: -gridBack / (track.lengthPx / track.total),
    lap: 1,
    nextCheckpoint: 0,
    // Unwrapped sample count of the next start/finish crossing. A lap
    // attempt's checkpoints are measured against this line's lap.
    nextLine: track.total,
    finished: false,
    finishTime: null,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    offTrack: false,
    drifting: false,
    scraping: false,
    smoke: 0,
    // AI only: how far ahead the pilot looks, and its racing-line offset.
    lookAhead: 0,
    lineOffset: 0,
    finishedPosition: 0,
  };
}

/** Forward speed along the nose (signed; negative is reversing). */
export function forwardSpeed(car) {
  return car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
}

/**
 * Steer one car for one fixed step. `control` is { steer -1..1, throttle
 * 0/1, brake 0/1, handbrake }. Returns flags the race layer turns into
 * particles and sound: { drifting, offTrack, scraping }.
 */
export function stepCar(car, dt, control, track) {
  // Every car steers on the same steering curve; profiles differ in top
  // speed, acceleration, braking and cornering grip, not in the wheel.
  const topSpeed = car.profile.topSpeed;
  const accel = car.profile.accel;
  const brake = car.profile.brake;
  const cornering = car.profile.cornering ?? 1;
  const prevSample = car.sample;
  const fwd = forwardSpeed(car);
  const speedAbs = Math.abs(fwd);

  // Throttle / brake / reverse along the nose.
  if (control.throttle) {
    const pull = accel * Math.max(0, 1 - Math.max(0, fwd) / topSpeed);
    car.vx += Math.cos(car.heading) * pull * dt;
    car.vy += Math.sin(car.heading) * pull * dt;
  }
  if (control.brake) {
    if (fwd > 5) {
      const dec = brake * dt;
      const cut = Math.min(dec, fwd);
      car.vx -= Math.cos(car.heading) * cut;
      car.vy -= Math.sin(car.heading) * cut;
    } else {
      car.vx -= Math.cos(car.heading) * accel * 0.45 * dt;
      car.vy -= Math.sin(car.heading) * accel * 0.45 * dt;
    }
  }

  // Steering fades as speed rises; the handbrake turns the car harder.
  const speed01 = Math.min(1, speedAbs / topSpeed);
  const baseTurn = PLAYER_TUNE.turnLow + (PLAYER_TUNE.turnHigh - PLAYER_TUNE.turnLow) * speed01;
  const drift = control.handbrake && speedAbs > 60;
  const turnRate = baseTurn * (drift ? PLAYER_TUNE.driftTurnBoost : 1) * cornering;
  const direction = fwd >= 0 ? 1 : -1;
  car.heading += control.steer * turnRate * dt * direction * Math.min(1, speedAbs / 40 + 0.15);

  // Grip: pull the velocity toward the heading. Loose when drifting or off
  // the asphalt, so the tail steps out and the car slides wide.
  const near = nearestOnTrack(track, car.x, car.y, car.sample);
  car.sample = near.index;
  car.offTrack = near.dist > track.halfWidth;
  const lateralKeep = drift ? 0.86 : car.offTrack ? 0.82 : 0.55;
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const along = car.vx * fx + car.vy * fy;
  let lx = car.vx - fx * along;
  let ly = car.vy - fy * along;
  lx *= lateralKeep;
  ly *= lateralKeep;
  car.vx = fx * along + lx;
  car.vy = fy * along + ly;

  // Drag: rolling drag always; the handbrake scrubs speed; grass drags
  // hard but never traps the car — it can still accelerate back onto the
  // road, just slower.
  const rollDrag = 0.12;
  car.vx *= Math.max(0, 1 - rollDrag * dt);
  car.vy *= Math.max(0, 1 - rollDrag * dt);
  const spd = Math.hypot(car.vx, car.vy);
  if (spd > 1) {
    let scrub = 0;
    if (drift) scrub += PLAYER_TUNE.driftScrub;
    if (car.offTrack) scrub += 240;
    const cut = Math.min(spd, scrub * dt);
    car.vx -= (car.vx / spd) * cut;
    car.vy -= (car.vy / spd) * cut;
  }
  if (drift) car.smoke = Math.min(1, car.smoke + dt * 6);
  else car.smoke = Math.max(0, car.smoke - dt * 3);

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Wall: past the verge the rock stops the car. Clamp it back onto the
  // verge, kill the outward slide, lose speed, throw sparks.
  const after = nearestOnTrack(track, car.x, car.y, car.sample);
  car.sample = after.index;
  car.scraping = false;
  const limit = track.halfWidth + WALL_MARGIN;
  if (after.dist > limit) {
    const p = pointAt(track, after.index);
    const h = headingAt(track, after.index);
    const nx = -Math.sin(h);
    const ny = Math.cos(h);
    const over = after.dist - limit;
    const side = after.lateral >= 0 ? 1 : -1;
    car.x -= nx * side * over;
    car.y -= ny * side * over;
    const outward = (car.vx * nx + car.vy * ny) * side;
    if (outward > 0) {
      car.vx -= nx * side * outward * (1 + PLAYER_TUNE.wallBounce);
      car.vy -= ny * side * outward * (1 + PLAYER_TUNE.wallBounce);
    }
    car.vx *= 0.985;
    car.vy *= 0.985;
    car.scraping = true;
  }

  car.speed = forwardSpeed(car);
  car.drifting = drift;
  // Progress along the loop, unwrapped so laps accumulate: the nearest
  // sample can only move a few samples per step, so the wrapped delta is
  // the true forward motion (reversing over the line does not un-lap).
  const moved = sampleDelta(track, prevSample, car.sample);
  car.unwrapped += Math.max(-2, Math.min(12, moved));
  return { drifting: drift, offTrack: car.offTrack, scraping: car.scraping };
}

/**
 * The AI pilot: pure pursuit of a point ahead on the centreline, braking
 * before high-curvature road. `rivalProgress` is the player's total progress
 * in px, for rubber-banding. Returns a control like the player's.
 */
export function aiControl(car, track, rivalProgressPx, totalProgressPx) {
  const fwd = Math.max(0, forwardSpeed(car));
  // Off the road the pilot looks close in, so it turns back onto the
  // asphalt instead of chasing a far point while sliding wide.
  const look = car.offTrack ? 60 : 70 + fwd * 0.32;
  const aheadIndex = wrapIndex(track, car.sample + Math.round(look / 4));
  const target = pointAt(track, aheadIndex);
  const h = headingAt(track, aheadIndex);
  // Racing line: the aggressive car hunts the inside on approach and swings
  // wide on exit; the steady car sits on the centreline.
  const sway = Math.sin(car.unwrapped * 0.01 + car.profile.aggression * 9) * 14 * car.profile.aggression;
  const tx = target[0] - Math.sin(h) * (car.lineOffset + sway);
  const ty = target[1] + Math.cos(h) * (car.lineOffset + sway);
  const want = Math.atan2(ty - car.y, tx - car.x);
  let diff = want - car.heading;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 3.0));

  // Corner speed: scan the road ahead for the tightest bend and brake to
  // the speed the steering can actually hold there. A car turning at rate
  // w through a bend of curvature k holds speed v = w / k; the steering
  // rate itself falls with speed, so solve that directly per profile.
  const cornering = car.profile.cornering ?? 1;
  const turnSlope = (PLAYER_TUNE.turnHigh - PLAYER_TUNE.turnLow) / car.profile.topSpeed;
  let cornerSpeed = car.profile.topSpeed;
  for (let ahead = 0; ahead < 320; ahead += 12) {
    const idx = wrapIndex(track, car.sample + Math.round(ahead / 4));
    const kappa = track.curvature[idx];
    if (kappa > 0.0004) {
      const denom = kappa - cornering * turnSlope;
      const allowed = denom > 0.0001 ? (cornering * PLAYER_TUNE.turnLow) / denom : car.profile.topSpeed;
      cornerSpeed = Math.min(cornerSpeed, allowed * 0.85);
    }
  }
  // Rubber-banding: ease off when well ahead of the player, push when behind.
  let pace = car.profile.topSpeed;
  const gap = rivalProgressPx - totalProgressPx;
  if (gap > RUBBER_BAND.aheadPx) pace *= RUBBER_BAND.ease;
  else if (gap < -RUBBER_BAND.behindPx) pace *= RUBBER_BAND.push;
  const targetSpeed = Math.min(pace, cornerSpeed);
  const throttle = fwd < targetSpeed ? 1 : 0;
  const brake = fwd > targetSpeed * 1.06 ? 1 : 0;
  // Drift the S-curves: the grippy car throws the tail out where the road
  // flicks left-right, which is also where the smoke reads on screen.
  const inSerpents = track.curvature[wrapIndex(track, car.sample + 30)] > 0.0012
    && track.curvature[wrapIndex(track, car.sample + 60)] > 0.0012;
  return {
    steer, throttle, brake,
    handbrake: inSerpents && fwd > 260 && car.profile.aggression > 0.45,
    pointer: null,
  };
}

/**
 * Total race progress of a car, in px of road, for positions and gaps.
 * `unwrapped` already accumulates across laps, so this is one number.
 */
export function progressPx(car, track) {
  return Math.max(0, car.unwrapped) * (track.lengthPx / track.total);
}
