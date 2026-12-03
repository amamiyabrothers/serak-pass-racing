// Boot and the one loop: input is read every frame, the race advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens:
// title, countdown, race, paused and results.
//
// ?seed=N fixes the race. ?shot=race|start|drift|finish (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createRace, EVENT_CHECKPOINT_MISS, EVENT_LAP, EVENT_SCRAPE, EVENT_SECTOR, PHASE_FINISHED, PHASE_RACE } from './race.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_PAUSED, SCREEN_RACE, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const race = createRace(random);
const renderer = createRenderer(canvas);
const audio = createAudio();

/** Test hook: the play-test driver reads race state through this. */
window.__serak = { race, seed };

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveBest(text) {
  try {
    window.localStorage.setItem(BEST_KEY, text);
  } catch {
    // Storage can be off (private windows): the best result then lasts
    // this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen, readBest());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastLights = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    race.reset();
    lastLights = 0;
    accumulator = 0;
    screen = SCREEN_COUNTDOWN;
    announce('Countdown. Three lights, then go.');
  }

  function finishRace() {
    screen = SCREEN_RESULTS;
    const player = race.state.results.find((r) => r.isPlayer);
    if (player) {
      const text = `Best result: P${player.position}/6 in ${renderer.fmtTime(player.totalTime)}`;
      if (text !== best) {
        best = text;
        saveBest(best);
      }
    }
    audio.fanfare();
    announce(`Finished P${player ? player.position : '?'}/6. Press R to race again.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_RESULTS) startRace();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_RACE;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_RACE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_RACE;
        announce('Racing.');
      }
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_RACE || screen === SCREEN_RESULTS || screen === SCREEN_PAUSED)) {
      startRace();
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    const drive = input.drive();
    // Mouse drag steers toward the pointer (converted back to world space
    // through the camera is overkill; the drag is an assist that nudges the
    // wheel left or right based on where the pointer sits on screen).
    if (drive.pointer && screen === SCREEN_RACE) {
      const centre = canvas.width / 2;
      const dead = 60;
      const offset = drive.pointer.x - centre;
      if (Math.abs(offset) > dead) drive.steer = Math.max(-1, Math.min(1, offset / 220));
      drive.throttle = 1;
    }
    const events = race.step(STEP, drive);
    if (race.state.phase === PHASE_RACE && screen === SCREEN_COUNTDOWN) screen = SCREEN_RACE;
    if (race.state.phase === PHASE_RACE) {
      const lights = race.state.lights;
      if (lights !== lastLights && lights <= 3) {
        audio.beep(false);
        lastLights = lights;
      }
      if (race.state.goT > 0 && lastLights === 3) {
        audio.beep(true);
        lastLights = 4;
      }
      const player = race.state.player;
      audio.engine(Math.min(1, Math.abs(player.speed) / player.profile.topSpeed), player.drifting);
      audio.skid(player.drifting || player.offTrack);
      if (events & EVENT_LAP) {
        audio.chime();
        announce(`Lap ${race.state.lap} of 3.`);
      }
      if (events & EVENT_SECTOR) announce(`${race.state.sectorName}.`);
      if (events & EVENT_CHECKPOINT_MISS) announce('Checkpoint missed. Lap not counted.');
      if (events & EVENT_SCRAPE) audio.scrape();
    }
    if (race.state.phase === PHASE_FINISHED && screen !== SCREEN_RESULTS) finishRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_COUNTDOWN || screen === SCREEN_RACE) {
      while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_RACE)) {
        step();
        accumulator -= STEP;
        if (race.state.phase === PHASE_FINISHED) break;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(race, screen, best);
  }

  // Leaving the tab pauses a running race rather than letting it run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_RACE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Serak Pass. Click or press Enter to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
