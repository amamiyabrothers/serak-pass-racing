// All canvas drawing: the coast, the track, the cars, the particles, the
// HUD, the minimap and every screen. Nothing here changes race state; it
// only paints what race.js hands it, so a screenshot is exactly what a
// player sees at that moment.
//
// Screens: TITLE, COUNTDOWN, RACE, PAUSED, RESULTS. The HUD stays off the
// road: lap top-centre, position top-left, timer + minimap top-right,
// speed bottom-right.
import { RACE, TRACK, VIEW } from './config.js';
import { forwardSpeed } from './car.js';
import { headingAt, pointAt, sectorAt } from './track.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

const FONT = '"Arial Black", Arial, sans-serif';
const BODY_FONT = 'Arial, sans-serif';

function fmtTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

function outlineText(ctx, text, x, y, font, fill, strokeWidth = 5) {
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = strokeWidth;
  ctx.strokeStyle = 'rgba(10, 14, 20, 0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const deco = createRandom(20261202);
  // Decorative scenery, placed once with a fixed seed so every run paints
  // the same coast: rock clusters on the mountain side, palms near the
  // harbour, wave lines on the sea.
  const rocks = [];
  for (let i = 0; i < 26; i += 1) {
    rocks.push({ x: deco.range(20, 260), y: deco.range(180, 1420), r: deco.range(14, 42) });
  }
  for (let i = 0; i < 10; i += 1) {
    rocks.push({ x: deco.range(300, 900), y: deco.range(60, 220), r: deco.range(12, 30) });
  }
  const palms = [];
  for (let i = 0; i < 12; i += 1) {
    palms.push({ x: deco.range(90, 1150), y: deco.range(1560, 1720), r: deco.range(10, 16) });
  }
  const waves = [];
  for (let i = 0; i < 18; i += 1) {
    waves.push({ x: deco.range(2460, 2580), y: deco.range(60, 1740), len: deco.range(30, 80) });
  }

  let cached = null;
  function trackCache(track) {
    if (cached && cached.track === track) return cached;
    const path = new Path2D();
    track.points.forEach((p, i) => {
      if (i === 0) path.moveTo(p[0], p[1]);
      else path.lineTo(p[0], p[1]);
    });
    path.closePath();
    // Curb segments: where the road bends hard, red/white dashes along
    // both edges of the asphalt.
    const curbs = [];
    for (let i = 0; i < track.total; i += 1) {
      if (track.curvature[i] < TRACK.curbMinCurvature) continue;
      const p = track.points[i];
      const h = headingAt(track, i);
      const nx = -Math.sin(h);
      const ny = Math.cos(h);
      const half = track.halfWidth;
      const dash = Math.floor(i / 6) % 2 === 0 ? '#d23c2e' : '#f4f1e8';
      curbs.push({ x1: p[0] + nx * half, y1: p[1] + ny * half, x2: p[0] + nx * (half + 7), y2: p[1] + ny * (half + 7), colour: dash });
      curbs.push({ x1: p[0] - nx * half, y1: p[1] - ny * half, x2: p[0] - nx * (half + 7), y2: p[1] - ny * (half + 7), colour: dash });
    }
    // Minimap geometry: the whole loop scaled into a 200 x 118 box.
    const xs = track.points.map((p) => p[0]);
    const ys = track.points.map((p) => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const scale = Math.min(196 / (maxX - minX), 114 / (maxY - minY));
    const mini = track.points.map((p) => [(p[0] - minX) * scale + 2, (p[1] - minY) * scale + 2]);
    cached = { track, path, curbs, mini, minX, minY, scale };
    return cached;
  }

  function drawBackground(track) {
    // Grass verge everywhere, then the sea on the east edge and sand
    // between the sea and the Cliff Straight. The fill runs well past the
    // world edge so the camera never shows bare canvas at the grid.
    ctx.fillStyle = '#69a24e';
    ctx.fillRect(-800, -800, track.world.width + 1600, track.world.height + 1600);
    ctx.fillStyle = '#5d9247';
    for (let i = 0; i < 40; i += 1) {
      const gx = (i * 173) % track.world.width;
      const gy = (i * 311) % track.world.height;
      ctx.beginPath();
      ctx.ellipse(gx, gy, 90, 46, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Sea: the whole eastern strip, with wave lines.
    ctx.fillStyle = '#2f6fb2';
    ctx.fillRect(2430, -800, 260, track.world.height + 1600);
    ctx.fillStyle = '#d9c08a';
    ctx.fillRect(2400, -800, 30, track.world.height + 1600);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 3;
    for (const w of waves) {
      ctx.beginPath();
      ctx.moveTo(w.x, w.y);
      ctx.lineTo(w.x + w.len, w.y + 6);
      ctx.stroke();
    }
    // Mountain rocks on the west and north.
    for (const r of rocks) {
      ctx.fillStyle = '#8a7f72';
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a89a88';
      ctx.beginPath();
      ctx.arc(r.x - r.r * 0.25, r.y - r.r * 0.3, r.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    // Palms near the harbour.
    for (const palm of palms) {
      ctx.strokeStyle = '#4c7a35';
      ctx.lineWidth = 4;
      for (let k = 0; k < 5; k += 1) {
        const a = (k / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(palm.x, palm.y);
        ctx.lineTo(palm.x + Math.cos(a) * palm.r, palm.y + Math.sin(a) * palm.r * 0.6 - 4);
        ctx.stroke();
      }
      ctx.fillStyle = '#7a5a34';
      ctx.beginPath();
      ctx.arc(palm.x, palm.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTrack(track) {
    const cache = trackCache(track);
    // White edge, then asphalt inside it, then the centre dashes.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#f4f1e8';
    ctx.lineWidth = track.halfWidth * 2 + 8;
    ctx.stroke(cache.path);
    ctx.strokeStyle = '#3c4148';
    ctx.lineWidth = track.halfWidth * 2;
    ctx.stroke(cache.path);
    ctx.strokeStyle = 'rgba(244, 241, 232, 0.75)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 30]);
    ctx.stroke(cache.path);
    ctx.setLineDash([]);
    // Red/white curbs on the corners.
    ctx.lineWidth = 7;
    ctx.lineCap = 'butt';
    for (const c of cache.curbs) {
      ctx.strokeStyle = c.colour;
      ctx.beginPath();
      ctx.moveTo(c.x1, c.y1);
      ctx.lineTo(c.x2, c.y2);
      ctx.stroke();
    }
    // Start/finish: a checkered band across the road, plus a gantry.
    const s = pointAt(track, 0);
    const h = headingAt(track, 0);
    const nx = -Math.sin(h);
    const ny = Math.cos(h);
    const cols = 8;
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const across = -track.halfWidth + (col + 0.5) * ((track.halfWidth * 2) / cols);
        const along = (row - 0.5) * 7;
        ctx.fillStyle = (row + col) % 2 === 0 ? '#111111' : '#f4f1e8';
        ctx.fillRect(
          s[0] + nx * across + Math.cos(h) * along - 4,
          s[1] + ny * across + Math.sin(h) * along - 4,
          8, 8,
        );
      }
    }
    // Gantry: two posts, one each side of the road, and a banner across it,
    // set just before the line so the checkers still read.
    ctx.save();
    ctx.translate(s[0], s[1]);
    ctx.rotate(h);
    ctx.fillStyle = '#22201c';
    ctx.fillRect(-4, -track.halfWidth - 12, 8, 8);
    ctx.fillRect(-4, track.halfWidth + 4, 8, 8);
    ctx.fillStyle = '#f5a623';
    ctx.fillRect(-29, -track.halfWidth - 8, 22, (track.halfWidth + 8) * 2);
    ctx.fillStyle = '#22201c';
    ctx.font = `bold 13px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.translate(-18, 0);
    ctx.rotate(Math.PI / 2);
    ctx.fillText('SERAK PASS', 0, 1);
    ctx.restore();
    ctx.restore();
  }

  // One car, drawn top-down: a shadow, four wheels, a body whose silhouette
  // is its identity, a windshield, headlights, and a white number roundel.
  function drawCar(car) {
    const p = car.profile;
    ctx.save();
    ctx.translate(car.x, car.y);
    // Shadow, offset down-right so the car lifts off the road.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(3, 4, 14, 8, car.heading, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(car.heading);
    const L = 24;
    const W = 13;
    // Wheels.
    ctx.fillStyle = '#14161a';
    for (const [wx, wy] of [[-8, -W / 2 - 1], [8, -W / 2 - 1], [-8, W / 2 - 1], [8, W / 2 - 1]]) {
      if (p.silhouette === 'openwheel') {
        ctx.beginPath();
        ctx.arc(wx, wy * 1.5, 3.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(wx - 3, wy, 6, 3);
      }
    }
    // Body by silhouette.
    ctx.fillStyle = p.colour;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (p.silhouette === 'wedge') {
      ctx.moveTo(L / 2, 0);
      ctx.lineTo(-L / 2 + 3, -W / 2);
      ctx.lineTo(-L / 2, -W / 2 + 2);
      ctx.lineTo(-L / 2, W / 2 - 2);
      ctx.lineTo(-L / 2 + 3, W / 2);
      ctx.closePath();
    } else if (p.silhouette === 'openwheel') {
      ctx.moveTo(L / 2 - 2, -3);
      ctx.lineTo(L / 2 - 6, -W / 2 + 4);
      ctx.lineTo(-L / 2 + 2, -W / 2 + 4);
      ctx.lineTo(-L / 2, 0);
      ctx.lineTo(-L / 2 + 2, W / 2 - 4);
      ctx.lineTo(L / 2 - 6, W / 2 - 4);
      ctx.lineTo(L / 2 - 2, 3);
      ctx.closePath();
    } else if (p.silhouette === 'pickup') {
      ctx.rect(-L / 2, -W / 2, L, W);
    } else {
      // hatch, coupe, touring: rounded body.
      ctx.roundRect(-L / 2, -W / 2, L, W, 4);
    }
    ctx.fill();
    ctx.stroke();
    // Silhouette details: coupe gets a long hood, touring a spoiler,
    // pickup a bed and a cab, hatch a roof.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    if (p.silhouette === 'coupe') {
      ctx.fillRect(2, -W / 2 + 1, L / 2 - 3, W - 2);
    } else if (p.silhouette === 'touring') {
      ctx.fillRect(-L / 2 - 1, -W / 2 - 1, 3, W + 2);
    } else if (p.silhouette === 'pickup') {
      ctx.fillRect(-L / 2 + 1, -W / 2 + 1, 7, W - 2);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.moveTo(-L / 2 + 8, -W / 2 + 1);
      ctx.lineTo(-L / 2 + 8, W / 2 - 1);
      ctx.stroke();
    } else if (p.silhouette === 'hatch') {
      ctx.fillRect(-4, -W / 2 + 2, 8, W - 4);
    }
    // Player stripe: amber with a dark centre stripe, findable in a crowd.
    if (p.isPlayer) {
      ctx.fillStyle = p.stripe;
      ctx.fillRect(-L / 2 + 1, -1.5, L - 2, 3);
    }
    // Windshield.
    ctx.fillStyle = 'rgba(20, 28, 38, 0.85)';
    ctx.beginPath();
    ctx.moveTo(4, -W / 2 + 2);
    ctx.lineTo(8, -W / 2 + 2);
    ctx.lineTo(8, W / 2 - 2);
    ctx.lineTo(4, W / 2 - 2);
    ctx.closePath();
    ctx.fill();
    // Headlights.
    ctx.fillStyle = '#fff8c9';
    ctx.fillRect(L / 2 - 1, -W / 2 + 2, 2, 2);
    ctx.fillRect(L / 2 - 1, W / 2 - 4, 2, 2);
    // Number roundel.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-1, 0, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111111';
    ctx.font = `bold 7px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.number, -1, 0.5);
    ctx.restore();
  }

  function drawParticles(particles) {
    for (const p of particles) {
      const a = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'smoke') {
        ctx.fillStyle = `rgba(230, 230, 230, ${0.55 * a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'dust') {
        ctx.fillStyle = `rgba(214, 186, 138, ${0.6 * a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(255, ${Math.floor(140 + 90 * a)}, 40, ${a})`;
        ctx.fillRect(p.x - 1, p.y - 1, 3, 3);
      }
    }
  }

  function drawSkids(skids) {
    ctx.strokeStyle = 'rgba(15, 15, 18, 0.5)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const s of skids) {
      ctx.moveTo(s.px, s.py);
      ctx.lineTo(s.x, s.y);
    }
    ctx.stroke();
  }

  function drawMinimap(race, x, y) {
    const track = race.state.track;
    const cache = trackCache(track);
    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 20, 0.72)';
    ctx.fillRect(x - 6, y - 6, 212, 130);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 6, y - 6, 212, 130);
    ctx.strokeStyle = '#f4f1e8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    cache.mini.forEach((pt, i) => {
      const px = x + pt[0];
      const py = y + pt[1];
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of race.state.cars) {
      const idx = car.sample;
      const pt = cache.mini[idx];
      ctx.fillStyle = car.profile.colour;
      ctx.beginPath();
      ctx.arc(x + pt[0], y + pt[1], car.profile.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHud(race, screen) {
    const state = race.state;
    const player = state.player;
    const pos = race.positionOf(player);
    const gap = race.gapToAhead(player);
    ctx.save();
    // Lap, top centre, with the sector name under it.
    outlineText(ctx, `LAP ${Math.min(RACE.laps, player.lap)}/${RACE.laps}`, VIEW.width / 2, 34, `900 34px ${FONT}`, '#ffffff');
    outlineText(ctx, state.sectorName.toUpperCase(), VIEW.width / 2, 62, `bold 14px ${BODY_FONT}`, '#ffd76a', 4);
    // Position, top left.
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `900 40px ${FONT}`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(10, 14, 20, 0.85)';
    ctx.strokeText(`P${pos}/6`, 24, 36);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`P${pos}/6`, 24, 36);
    ctx.font = `bold 16px ${BODY_FONT}`;
    ctx.fillStyle = gap === null ? '#8dff9e' : '#ffd76a';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(10, 14, 20, 0.85)';
    const gapText = gap === null ? 'LEADER' : `+${gap.toFixed(1)}s`;
    ctx.strokeText(gapText, 26, 66);
    ctx.fillText(gapText, 26, 66);
    // Timer, top right, with best lap under it.
    ctx.textAlign = 'right';
    ctx.font = `900 26px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(10, 14, 20, 0.85)';
    ctx.strokeText(fmtTime(state.raceTime), VIEW.width - 24, 30);
    ctx.fillText(fmtTime(state.raceTime), VIEW.width - 24, 30);
    ctx.font = `bold 14px ${BODY_FONT}`;
    ctx.fillStyle = '#cfe3ff';
    ctx.fillText(`BEST ${fmtTime(player.bestLap)}`, VIEW.width - 24, 56);
    drawMinimap(race, VIEW.width - 224, 78);
    // Speed, bottom right, huge, with a bar under it.
    const kmh = race.kmh(player);
    ctx.textAlign = 'right';
    ctx.font = `900 54px ${FONT}`;
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(10, 14, 20, 0.85)';
    ctx.strokeText(String(kmh), VIEW.width - 96, VIEW.height - 44);
    ctx.fillStyle = kmh > 150 ? '#ffd76a' : '#ffffff';
    ctx.fillText(String(kmh), VIEW.width - 96, VIEW.height - 44);
    ctx.font = `bold 16px ${BODY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('km/h', VIEW.width - 24, VIEW.height - 40);
    const barW = 190;
    const speed01 = Math.min(1, Math.abs(forwardSpeed(player)) / player.profile.topSpeed);
    ctx.fillStyle = 'rgba(10, 14, 20, 0.6)';
    ctx.fillRect(VIEW.width - 24 - barW, VIEW.height - 26, barW, 10);
    ctx.fillStyle = speed01 > 0.85 ? '#ff5a3c' : '#8dff9e';
    ctx.fillRect(VIEW.width - 24 - barW, VIEW.height - 26, barW * speed01, 10);
    // Controls hint, bottom left, quiet.
    ctx.textAlign = 'left';
    ctx.font = `13px ${BODY_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fillText('WASD drive · SPACE drift · P pause · R restart', 24, VIEW.height - 20);
    ctx.restore();

    // Countdown lights, centre screen but high enough to clear the grid.
    if (screen === SCREEN_COUNTDOWN || state.phase === 'countdown') {
      const cx = VIEW.width / 2;
      const cy = 168;
      for (let i = 0; i < 3; i += 1) {
        const lit = state.lights > i;
        ctx.fillStyle = lit ? '#ff2e1f' : '#3a2020';
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx + (i - 1) * 62, cy, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (lit) {
          ctx.fillStyle = 'rgba(255, 60, 40, 0.35)';
          ctx.beginPath();
          ctx.arc(cx + (i - 1) * 62, cy, 32, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    if (state.goT > 0 && state.phase === 'race') {
      outlineText(ctx, 'GO!', VIEW.width / 2, VIEW.height / 2 - 40, `900 64px ${FONT}`, '#8dff9e', 8);
    }
    if (state.bannerT > 0 && state.banner) {
      outlineText(ctx, state.banner, VIEW.width / 2, 110, `900 40px ${FONT}`, '#ffd76a', 7);
    }
    if (state.sectorFlashT > 0 && state.sectorFlash) {
      const blink = Math.floor(state.sectorFlashT * 6) % 2 === 0;
      if (blink) outlineText(ctx, state.sectorFlash, VIEW.width / 2, VIEW.height / 2 + 90, `900 30px ${FONT}`, '#ff5a3c', 6);
    }
    // Speed lines at the screen edge when the car is really moving.
    const fast01 = Math.min(1, Math.abs(forwardSpeed(player)) / player.profile.topSpeed);
    if (fast01 > 0.75 && screen === SCREEN_RACE) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${(fast01 - 0.75) * 1.6})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 10; i += 1) {
        const y = (i * 97 + state.raceTime * 900) % VIEW.height;
        ctx.beginPath();
        ctx.moveTo(6, y);
        ctx.lineTo(46, y);
        ctx.moveTo(VIEW.width - 6, (y + 300) % VIEW.height);
        ctx.lineTo(VIEW.width - 46, (y + 300) % VIEW.height);
        ctx.stroke();
      }
    }
  }

  function drawTitle(race, bestText) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 18, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    outlineText(ctx, 'SERAK PASS', VIEW.width / 2, 210, `900 84px ${FONT}`, '#f5a623', 10);
    outlineText(ctx, 'CLIFFSIDE CIRCUIT', VIEW.width / 2, 272, `900 30px ${FONT}`, '#ffffff', 6);
    outlineText(ctx, 'Six cars. Three laps. One mountain pass.', VIEW.width / 2, 322, `bold 20px ${BODY_FONT}`, '#cfe3ff', 4);
    const pulse = 0.65 + 0.35 * Math.sin(race.state.raceTime * 4 + 1.2);
    ctx.globalAlpha = pulse;
    outlineText(ctx, 'Click or press Enter to race', VIEW.width / 2, 400, `bold 24px ${BODY_FONT}`, '#ffffff', 5);
    ctx.globalAlpha = 1;
    outlineText(ctx, 'WASD / arrows — drive    SPACE — handbrake drift    P — pause    R — restart', VIEW.width / 2, 452, `16px ${BODY_FONT}`, '#e8e4da', 4);
    outlineText(ctx, 'Brake early. Carry speed through the corners. Beat the field to the line.', VIEW.width / 2, 484, `italic 16px ${BODY_FONT}`, '#ffd76a', 4);
    if (bestText) outlineText(ctx, bestText, VIEW.width / 2, 540, `bold 18px ${BODY_FONT}`, '#8dff9e', 4);
    ctx.restore();
  }

  function drawResults(race) {
    const state = race.state;
    const playerResult = state.results.find((r) => r.isPlayer);
    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 18, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const panelX = VIEW.width / 2 - 300;
    const panelY = 96;
    ctx.fillStyle = 'rgba(16, 22, 30, 0.94)';
    ctx.fillRect(panelX, panelY, 600, 480);
    ctx.strokeStyle = '#f5a623';
    ctx.lineWidth = 3;
    ctx.strokeRect(panelX, panelY, 600, 480);
    outlineText(ctx, 'FINISH', VIEW.width / 2, panelY + 44, `900 44px ${FONT}`, '#ffffff', 7);
    if (playerResult) {
      outlineText(ctx, `P${playerResult.position}/6  —  ${fmtTime(playerResult.totalTime)}`, VIEW.width / 2, panelY + 96, `900 30px ${FONT}`, playerResult.position <= 3 ? '#ffd76a' : '#ffffff', 6);
      outlineText(ctx, `BEST LAP ${fmtTime(playerResult.bestLap)}`, VIEW.width / 2, panelY + 134, `bold 18px ${BODY_FONT}`, '#cfe3ff', 4);
    }
    ctx.font = `bold 17px ${BODY_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    state.results.forEach((r, i) => {
      const y = panelY + 178 + i * 34;
      ctx.fillStyle = r.isPlayer ? '#ffd76a' : '#ffffff';
      const time = r.totalTime === null ? 'DNF' : fmtTime(r.totalTime);
      ctx.fillText(`P${r.position}  #${r.number} ${r.name}`, panelX + 40, y);
      ctx.textAlign = 'right';
      ctx.fillText(time, panelX + 560, y);
      ctx.textAlign = 'left';
    });
    if (playerResult && playerResult.lapTimes.length > 0) {
      const laps = playerResult.lapTimes.map((t, i) => `L${i + 1} ${fmtTime(t)}`).join('   ');
      outlineText(ctx, laps, VIEW.width / 2, panelY + 400, `15px ${BODY_FONT}`, '#cfe3ff', 4);
    }
    const pulse = 0.65 + 0.35 * Math.sin(race.state.raceTime * 4 + 1.2);
    ctx.globalAlpha = pulse;
    outlineText(ctx, 'Press R or click to race again', VIEW.width / 2, panelY + 444, `bold 20px ${BODY_FONT}`, '#ffffff', 5);
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawPaused() {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 18, 0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    outlineText(ctx, 'PAUSED', VIEW.width / 2, VIEW.height / 2 - 20, `900 56px ${FONT}`, '#ffffff', 8);
    outlineText(ctx, 'Press P or Enter to keep racing', VIEW.width / 2, VIEW.height / 2 + 40, `bold 20px ${BODY_FONT}`, '#cfe3ff', 5);
    ctx.restore();
  }

  function draw(race, screen, bestText) {
    const state = race.state;
    const player = state.player;
    const speed01 = Math.min(1, Math.abs(forwardSpeed(player)) / player.profile.topSpeed);
    const zoom = 1.04 - speed01 * 0.2;
    // Camera follows the player with a look-ahead along its velocity.
    const camX = player.x + player.vx * 0.22;
    const camY = player.y + player.vy * 0.22;
    ctx.save();
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    ctx.translate(VIEW.width / 2, VIEW.height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-camX, -camY);
    drawBackground(state.track);
    drawTrack(state.track);
    drawSkids(state.skids);
    for (const car of state.cars) drawCar(car);
    drawParticles(state.particles);
    ctx.restore();

    if (screen === SCREEN_TITLE) {
      drawTitle(race, bestText);
      return;
    }
    drawHud(race, screen);
    if (screen === SCREEN_RESULTS) drawResults(race);
    else if (screen === SCREEN_PAUSED) drawPaused();
  }

  return { draw, fmtTime };
}
