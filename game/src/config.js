// SERAK PASS — Cliffside Circuit: every tuning number lives here, so the
// feel of the race can be changed in one place without touching the rules.
export const STEP = 1 / 60;
export const WORLD = { width: 2600, height: 1800 };
export const VIEW = { width: 1280, height: 720 };
export const BEST_KEY = 'serak-pass-best-result';

// Track geometry: a closed coastal loop, ~46 px of asphalt each side of the
// centreline. Cars are 24 x 13 px, so two cars can fight side by side.
export const TRACK = {
  halfWidth: 46,
  samplesPerSegment: 48,
  curbMinCurvature: 0.0016,
};

// Race shape: three laps, six cars, standing start. Countdown lights change
// every COUNTDOWN_STEP seconds; the gantry shows three reds, then green.
export const RACE = {
  laps: 3,
  cars: 6,
  countdownStep: 0.8,
  finishSlowmo: 1,
};

// Speed shown to the player: 1 px/s of world speed reads as this many km/h.
export const KMH_PER_PXS = 0.36;
// Speeds are in px/s. The player tops out near 194 km/h on the straight.
export const PLAYER_TUNE = {
  topSpeed: 540,
  accel: 430,
  brake: 760,
  reverseMax: 170,
  // Steering: how fast the nose turns at crawling speed and at full speed.
  // The hairpin (radius ~120 px) needs a hard turn even at speed, so the
  // high-speed rate stays generous: this is an arcade racer, not a sim.
  turnLow: 3.4,
  turnHigh: 1.9,
  // Drift: handbrake keeps the tail out (lateral slide decays slowly) and
  // turns the car harder, but scrubs speed the longer it is held.
  driftTurnBoost: 1.55,
  driftScrub: 55,
  wallBounce: 0.35,
};

// One handling profile per rival. Colour AND silhouette differ, so the field
// reads at a glance; the numbers differ, so each rival drives differently.
export const PROFILES = [
  {
    name: 'YOU', colour: '#f5a623', stripe: '#22201c', silhouette: 'pickup',
    number: '7', topSpeed: 540, accel: 430, grip: 1.0, brake: 760, cornering: 1.0,
    aggression: 0.5, isPlayer: true,
  },
  {
    name: 'VEX', colour: '#d23c2e', stripe: '#ffffff', silhouette: 'wedge',
    number: '11', topSpeed: 562, accel: 400, grip: 0.92, brake: 700, cornering: 0.88,
    aggression: 0.65, isPlayer: false,
  },
  {
    name: 'MIRA', colour: '#1fa8a0', stripe: '#ffffff', silhouette: 'hatch',
    number: '23', topSpeed: 502, accel: 470, grip: 1.12, brake: 830, cornering: 1.14,
    aggression: 0.55, isPlayer: false,
  },
  {
    name: 'JUNO', colour: '#7a4fd0', stripe: '#ffffff', silhouette: 'coupe',
    number: '5', topSpeed: 528, accel: 440, grip: 1.03, brake: 780, cornering: 1.02,
    aggression: 0.5, isPlayer: false,
  },
  {
    name: 'OTTO', colour: '#3f9e4d', stripe: '#ffffff', silhouette: 'openwheel',
    number: '31', topSpeed: 536, accel: 455, grip: 0.98, brake: 760, cornering: 1.0,
    aggression: 0.9, isPlayer: false,
  },
  {
    name: 'SOL', colour: '#e8e4da', stripe: '#3a3f46', silhouette: 'touring',
    number: '2', topSpeed: 516, accel: 435, grip: 1.05, brake: 790, cornering: 1.05,
    aggression: 0.4, isPlayer: false,
  },
];

// Rubber-banding: an AI car this far ahead of the player (in px of track
// progress) eases off; this far behind it pushes. The field stays close all
// race without ever looking scripted.
export const RUBBER_BAND = { aheadPx: 420, behindPx: 420, ease: 0.94, push: 1.07 };
