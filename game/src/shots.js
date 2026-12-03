// The screenshot scenes behind ?shot=race|start|drift|finish. Each one plays
// the real rules forward from a fresh race with a fixed seed, every car
// steered by the same autopilot a careful player would use (pure pursuit of
// the racing line, braking before the tight bends), so the frame is what a
// real race looks like — and the same seed always gives the same frame.
import { STEP } from './config.js';
import { aiControl, progressPx } from './car.js';
import { PHASE_FINISHED, PHASE_RACE } from './race.js';
import { SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_RESULTS } from './render.js';

// How long each scene may simulate before it is staged as-is.
const RACE_MAX_SECONDS = 150;
const FINISH_MAX_SECONDS = 420;

function autopilotDrive(race, car) {
  const playerProgress = progressPx(race.state.player, race.state.track);
  return aiControl(car, race.state.track, playerProgress, progressPx(car, race.state.track));
}

/** Run the race forward with every car on autopilot until `stop` says so. */
function simulate(race, stop, maxSeconds) {
  const steps = Math.floor(maxSeconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const state = race.state;
    if (state.phase === 'countdown') {
      race.step(STEP, { steer: 0, throttle: 0, brake: 0, handbrake: false, pointer: null });
    } else if (state.phase === PHASE_RACE) {
      const drive = autopilotDrive(race, state.player);
      race.step(STEP, drive);
    } else {
      break;
    }
    if (stop(race)) return true;
  }
  return false;
}

function sectorSample(race, name) {
  const track = race.state.track;
  const sector = track.sectors.find((s) => s.name === name);
  return sector ? sector.start : 0;
}

/**
 * Stage `name` on a fresh race and return the screen to draw over it.
 * race: the mid-race fight through The Hook on lap 2. start: the grid
 * under three red lights. drift: the player sliding through the Twin
 * Serpents with smoke behind. finish: the results board after the line.
 */
export function stageShot(name, race) {
  race.reset();
  const state = race.state;

  if (name === 'start') {
    // Hold the countdown with all three reds lit.
    for (let i = 0; i < Math.floor(2.6 / STEP); i += 1) {
      race.step(STEP, { steer: 0, throttle: 0, brake: 0, handbrake: false, pointer: null });
    }
    return { screen: SCREEN_COUNTDOWN, best: 0 };
  }

  if (name === 'race') {
    const hook = sectorSample(race, 'The Hook');
    const lapBase = state.track.total;
    simulate(race, (r) => {
      const p = r.state.player;
      return p.lap === 2 && p.unwrapped >= lapBase + hook && p.unwrapped < lapBase + hook + 200;
    }, RACE_MAX_SECONDS);
    return { screen: SCREEN_RACE, best: 0 };
  }

  if (name === 'drift') {
    const serpents = sectorSample(race, 'Twin Serpents');
    // Reach the S-curves, then hold the handbrake through them so the
    // player car slides with smoke and skid marks behind it.
    simulate(race, (r) => r.state.player.unwrapped >= serpents + 40, RACE_MAX_SECONDS);
    const steps = Math.floor(1.4 / STEP);
    for (let i = 0; i < steps; i += 1) {
      const drive = autopilotDrive(race, state.player);
      drive.handbrake = true;
      race.step(STEP, drive);
    }
    return { screen: SCREEN_RACE, best: 0 };
  }

  // finish: run the whole race out on autopilot, then show the board.
  // The staged player runs a touch quicker than the field, so the board
  // shows a mid-field finish rather than last — the same rules, just a
  // driver having a good day.
  state.player.profile = { ...state.player.profile, topSpeed: 575, cornering: 1.08, aggression: 0.9 };
  simulate(race, (r) => r.state.phase === PHASE_FINISHED, FINISH_MAX_SECONDS);
  return { screen: SCREEN_RESULTS, best: 0 };
}
