// The race: the grid, the countdown, laps, checkpoints, positions, timing,
// and everything that happens when cars meet the road or each other.
//
// A lap counts only when the car passes every sector checkpoint in order
// and then crosses the line. Cutting a corner skips a checkpoint, the lap
// is not counted, and the HUD flashes CHECKPOINT MISSED until the sector
// is re-entered in order. Positions come from total road progress, so a
// car that is a lap up is always ahead of one that is not.
import { KMH_PER_PXS, PROFILES, RACE, STEP } from './config.js';
import { aiControl, createCar, forwardSpeed, progressPx, stepCar } from './car.js';
import { buildTrack, headingAt, pointAt, sectorAt, wrapIndex } from './track.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_CHECKPOINT_MISS = 4;
export const EVENT_SECTOR = 8;
export const EVENT_SCRAPE = 16;

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_FINISHED = 'finished';

const GRID_SPACING = 64;
const GRID_LANE = 26;

export function createRace(random) {
  const track = buildTrack();
  const state = {
    track,
    random,
    cars: [],
    phase: PHASE_COUNTDOWN,
    countdownT: 0,
    lights: 0,
    raceTime: 0,
    lap: 1,
    sectorName: track.sectors[0].name,
    sectorFlash: '',
    sectorFlashT: 0,
    banner: '',
    bannerT: 0,
    goT: 0,
    results: [],
    player: null,
    particles: [],
    skids: [],
    finalLapShown: false,
    playerMissedT: 0,
    finishedCount: 0,
  };

  function reset() {
    state.cars = [];
    // Grid: two columns, player last (P6) so the race is a fight forward.
    // Rivals ahead in qualifying order; the player starts at the back.
    const order = [PROFILES[1], PROFILES[2], PROFILES[3], PROFILES[4], PROFILES[5], PROFILES[0]];
    for (let i = 0; i < order.length; i += 1) {
      const row = Math.floor(i / 2);
      const lane = (i % 2 === 0 ? -1 : 1) * GRID_LANE;
      const car = createCar(order[i], 30 + row * GRID_SPACING, lane, track);
      car.gridSlot = i;
      // A touch of seeded variety in each AI's racing line.
      car.lineOffset = random.range(-12, 12);
      state.cars.push(car);
    }
    state.player = state.cars.find((c) => c.profile.isPlayer);
    state.phase = PHASE_COUNTDOWN;
    state.countdownT = 0;
    state.lights = 0;
    state.raceTime = 0;
    state.lap = 1;
    state.sectorName = track.sectors[0].name;
    state.sectorFlash = '';
    state.sectorFlashT = 0;
    state.banner = '';
    state.bannerT = 0;
    state.goT = 0;
    state.results = [];
    state.particles = [];
    state.skids = [];
    state.finalLapShown = false;
    state.playerMissedT = 0;
    state.finishedCount = 0;
  }

  function spawnParticle(kind, x, y, vx, vy, life, size) {
    if (state.particles.length > 420) state.particles.shift();
    state.particles.push({ kind, x, y, vx, vy, life, maxLife: life, size });
  }

  function exhaust(car, flags) {
    const back = 12;
    const bx = car.x - Math.cos(car.heading) * back;
    const by = car.y - Math.sin(car.heading) * back;
    if (flags.drifting) {
      for (let i = 0; i < 3; i += 1) {
        spawnParticle('smoke', bx + random.range(-4, 4), by + random.range(-4, 4),
          random.range(-14, 14), random.range(-14, 14), random.range(0.5, 0.9), random.range(5, 9));
      }
      // Skid marks: the rear wheels draw two dark lines while sliding.
      const px = -Math.sin(car.heading);
      const py = Math.cos(car.heading);
      for (const side of [-1, 1]) {
        const wx = car.x - Math.cos(car.heading) * 8 + px * side * 5;
        const wy = car.y - Math.sin(car.heading) * 8 + py * side * 5;
        state.skids.push({ x: wx, y: wy, px: wx - car.vx * STEP * 2, py: wy - car.vy * STEP * 2, a: 0.5 });
      }
      if (state.skids.length > 900) state.skids.splice(0, state.skids.length - 900);
    } else if (flags.offTrack) {
      spawnParticle('dust', bx, by, random.range(-10, 10), random.range(-10, 10), 0.6, random.range(4, 7));
    }
    if (flags.scraping) {
      for (let i = 0; i < 4; i += 1) {
        spawnParticle('spark', car.x + random.range(-8, 8), car.y + random.range(-8, 8),
          random.range(-90, 90), random.range(-90, 90), random.range(0.15, 0.35), 2);
      }
    }
  }

  // A car beached off the road at walking pace gets towed back onto the
  // centreline after a few seconds, so a bad corner never soft-locks a
  // race for the player or the autopilot.
  function rescueStuck(dt) {
    for (const car of state.cars) {
      if (car.finished) continue;
      if (Math.abs(car.speed) < 30 && state.raceTime > 5) {
        car.stuckT = (car.stuckT ?? 0) + dt;
        if (car.stuckT > 3) {
          const p = pointAt(track, car.sample);
          const h = headingAt(track, car.sample);
          car.x = p[0];
          car.y = p[1];
          car.heading = h;
          car.vx = Math.cos(h) * 60;
          car.vy = Math.sin(h) * 60;
          car.stuckT = 0;
        }
      } else {
        car.stuckT = 0;
      }
    }
  }
  function resolveBumps() {
    const cars = state.cars;
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = 24;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          const swap = 0.12;
          const avx = a.vx;
          const avy = a.vy;
          a.vx = a.vx * (1 - swap) + b.vx * swap;
          a.vy = a.vy * (1 - swap) + b.vy * swap;
          b.vx = b.vx * (1 - swap) + avx * swap;
          b.vy = b.vy * (1 - swap) + avy * swap;
        }
      }
    }
  }

  function positions() {
    return [...state.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return progressPx(b, track) - progressPx(a, track);
    });
  }

  function positionOf(car) {
    return positions().indexOf(car) + 1;
  }

  function gapToAhead(car) {
    const order = positions();
    const idx = order.indexOf(car);
    if (idx <= 0) return null;
    const ahead = order[idx - 1];
    const gapPx = progressPx(ahead, track) - progressPx(car, track);
    const speed = Math.max(40, Math.abs(forwardSpeed(car)));
    return gapPx / speed;
  }

  function checkLapAndCheckpoints(car, events) {
    const total = track.total;
    const cps = track.checkpoints;
    // This lap attempt starts one lap before the next line crossing.
    const lapBase = car.nextLine - total;
    if (car.nextCheckpoint < cps.length) {
      const cp = lapBase + cps[car.nextCheckpoint];
      if (car.unwrapped >= cp) {
        car.nextCheckpoint += 1;
        if (car.profile.isPlayer) {
          state.sectorName = sectorAt(track, cps[car.nextCheckpoint - 1]).name;
          events |= EVENT_SECTOR;
        }
      }
    }
    // The line: only counts when every checkpoint was passed in order.
    if (car.unwrapped >= car.nextLine) {
      if (car.nextCheckpoint >= cps.length) {
        const lapTime = state.raceTime - car.lapStart;
        car.lapTimes.push(lapTime);
        if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
        car.lap += 1;
        car.nextCheckpoint = 0;
        car.nextLine += total;
        car.lapStart = state.raceTime;
        if (car.profile.isPlayer) {
          events |= EVENT_LAP;
          if (car.lap === RACE.laps) {
            state.banner = 'FINAL LAP';
            state.bannerT = 2.5;
            state.finalLapShown = true;
          }
        }
        if (car.lap > RACE.laps) {
          car.finished = true;
          car.finishTime = state.raceTime;
          state.finishedCount += 1;
          events |= EVENT_FINISH;
        }
      } else {
        // Crossed the line with a checkpoint skipped: no lap. The attempt
        // is over; the next attempt's checkpoints lie in the lap ahead.
        if (car.profile.isPlayer) {
          state.sectorFlash = 'CHECKPOINT MISSED';
          state.sectorFlashT = 2.2;
          state.playerMissedT = state.raceTime;
          events |= EVENT_CHECKPOINT_MISS;
        }
        car.nextCheckpoint = 0;
        car.nextLine += total;
        car.lapStart = state.raceTime;
      }
    }
    return events;
  }

  function step(dt, playerDrive) {
    let events = 0;
    if (state.phase === PHASE_COUNTDOWN) {
      state.countdownT += dt;
      const lit = Math.min(3, Math.floor(state.countdownT / RACE.countdownStep) + 1);
      state.lights = lit;
      if (state.countdownT >= RACE.countdownStep * 3 + 0.25) {
        state.phase = PHASE_RACE;
        state.goT = 0.9;
        for (const car of state.cars) car.lapStart = 0;
      }
      return events;
    }
    if (state.phase !== PHASE_RACE) return events;
    state.raceTime += dt;
    if (state.goT > 0) state.goT -= dt;
    if (state.bannerT > 0) state.bannerT -= dt;
    if (state.sectorFlashT > 0) state.sectorFlashT -= dt;

    const playerProgress = progressPx(state.player, track);
    for (const car of state.cars) {
      if (car.finished) continue;
      const control = car.profile.isPlayer
        ? playerDrive
        : aiControl(car, track, playerProgress, progressPx(car, track));
      const flags = stepCar(car, dt, control, track);
      if (car.profile.isPlayer && flags.scraping) events |= EVENT_SCRAPE;
      exhaust(car, flags);
      events = checkLapAndCheckpoints(car, events);
    }
    resolveBumps();
    rescueStuck(dt);
    state.lap = Math.min(RACE.laps, state.player.lap);

    // Particles age and drift.
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += dt * 6;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.skids.length - 1; i >= 0; i -= 1) {
      state.skids[i].a -= dt * 0.06;
      if (state.skids[i].a <= 0) state.skids.splice(i, 1);
    }

    if (state.player.finished) {
      state.phase = PHASE_FINISHED;
      state.results = positions().map((car, i) => ({
        position: i + 1,
        name: car.profile.name,
        number: car.profile.number,
        colour: car.profile.colour,
        totalTime: car.finished ? car.finishTime : null,
        bestLap: car.bestLap,
        lapTimes: car.lapTimes,
        isPlayer: car.profile.isPlayer,
      }));
    }
    return events;
  }

  reset();

  return {
    state,
    reset,
    step,
    positions,
    positionOf,
    gapToAhead,
    /** km/h shown on the speedometer. */
    kmh(car) {
      return Math.round(Math.abs(forwardSpeed(car)) * KMH_PER_PXS);
    },
  };
}
