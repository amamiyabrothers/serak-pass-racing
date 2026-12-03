// The track: a closed coastal loop defined by control points, smoothed into
// a dense centreline with a Catmull-Rom spline. Everything else — sectors,
// checkpoints, the minimap, the racing line — is read off this centreline.
//
// The loop, in driving order: start/finish straight along the harbour,
// the long Cliff Straight up the sea side, The Hook (a 180° hairpin),
// the Twin Serpents S-curves, the long Carousel sweep, and the Harbour
// Esses back onto the straight. The sea sits east of the Cliff Straight;
// the mountain sits west and north.
import { TRACK, WORLD } from './config.js';

const CONTROL = [
  [1500, 1495], [1950, 1490], [2280, 1380],
  [2360, 1000], [2320, 620], [2050, 360], [1800, 280],
  [1580, 330], [1350, 430], [1150, 280], [950, 420],
  [750, 300], [520, 420], [330, 650], [300, 950],
  [430, 1180], [560, 1330], [780, 1290], [1000, 1400],
  [1150, 1480], [1400, 1490],
];

// Sector boundaries are control-point segments, so each named sector really
// is that piece of road. Checkpoints sit on the boundaries.
const SECTORS = [
  { name: 'Cliff Straight', fromSeg: 0, toSeg: 5 },
  { name: 'The Hook', fromSeg: 5, toSeg: 8 },
  { name: 'Twin Serpents', fromSeg: 8, toSeg: 12 },
  { name: 'Carousel', fromSeg: 12, toSeg: 16 },
  { name: 'Harbour Esses', fromSeg: 16, toSeg: CONTROL.length },
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack() {
  const per = TRACK.samplesPerSegment;
  const count = CONTROL.length;
  const points = [];
  for (let seg = 0; seg < count; seg += 1) {
    const p0 = CONTROL[(seg - 1 + count) % count];
    const p1 = CONTROL[seg];
    const p2 = CONTROL[(seg + 1) % count];
    const p3 = CONTROL[(seg + 2) % count];
    for (let step = 0; step < per; step += 1) {
      points.push(catmullRom(p0, p1, p2, p3, step / per));
    }
  }
  const total = points.length;

  // Arc length per sample, for progress in px and for the minimap.
  const stepLen = new Float64Array(total);
  let lengthPx = 0;
  for (let i = 0; i < total; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % total];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    stepLen[i] = d;
    lengthPx += d;
  }
  const cumLen = new Float64Array(total + 1);
  for (let i = 0; i < total; i += 1) cumLen[i + 1] = cumLen[i] + stepLen[i];

  // Curvature per sample (radians of heading change per px), for AI braking
  // and for painting red/white curbs on the corners that need them. Measured
  // over a wide baseline (8 samples either side) and smoothed, so a single
  // spline wobble never reads as a hairpin and brakes the whole field.
  const raw = new Float64Array(total);
  const span = 8;
  for (let i = 0; i < total; i += 1) {
    const a = points[(i - span + total) % total];
    const b = points[i];
    const c = points[(i + span) % total];
    const h1 = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const h2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let diff = h2 - h1;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const arc = cumLen[Math.min(i + span, total)] - cumLen[Math.max(i - span, 0)];
    raw[i] = Math.abs(diff) / Math.max(20, arc);
  }
  const curvature = new Float64Array(total);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < total; i += 1) {
      let sum = 0;
      for (let k = -2; k <= 2; k += 1) sum += raw[(i + k + total) % total];
      curvature[i] = sum / 5;
    }
    raw.set(curvature);
  }

  const sectors = SECTORS.map((s) => ({
    name: s.name,
    start: (s.fromSeg * per) % total,
    end: (s.toSeg * per) % total,
  }));
  // Checkpoints: the sector boundaries after the start line, in order.
  const checkpoints = sectors.slice(1).map((s) => s.start);

  return {
    points, total, lengthPx, cumLen, curvature, sectors, checkpoints,
    halfWidth: TRACK.halfWidth,
    world: WORLD,
    startIndex: 0,
  };
}

/** Wrap an index into [0, total). A non-finite index means a broken caller. */
export function wrapIndex(track, i) {
  if (!Number.isFinite(i)) return 0;
  return ((i % track.total) + track.total) % track.total;
}

/** Centreline point at a (possibly wrapped) sample index. */
export function pointAt(track, i) {
  return track.points[wrapIndex(track, i)];
}

/** Heading (radians) of the centreline at a sample index. */
export function headingAt(track, i) {
  const a = pointAt(track, i);
  const b = pointAt(track, i + 3);
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

/** Which named sector a sample index sits in. */
export function sectorAt(track, i) {
  const idx = wrapIndex(track, i);
  for (const s of track.sectors) {
    if (s.start <= s.end) {
      if (idx >= s.start && idx < s.end) return s;
    } else if (idx >= s.start || idx < s.end) return s;
  }
  return track.sectors[0];
}

/**
 * Nearest centreline sample to (x, y), searching a window around `hint`
 * (the last known index) so a car never snaps across the loop. Returns
 * { index, dist, lateral } where lateral is signed: positive is left of the
 * driving direction.
 */
export function nearestOnTrack(track, x, y, hint) {
  const window = 90;
  let best = hint;
  let bestDist = Infinity;
  for (let off = -window; off <= window; off += 1) {
    const i = wrapIndex(track, hint + off);
    const p = track.points[i];
    const dx = x - p[0];
    const dy = y - p[1];
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  const p = track.points[best];
  const h = headingAt(track, best);
  // Signed lateral offset: cross product of heading and (car - point).
  const lateral = (x - p[0]) * -Math.sin(h) + (y - p[1]) * Math.cos(h);
  return { index: best, dist: Math.sqrt(bestDist), lateral };
}

/** Signed progress, in samples, from index a to index b along the loop. */
export function sampleDelta(track, from, to) {
  let d = wrapIndex(track, to - from);
  if (d > track.total / 2) d -= track.total;
  return d;
}
