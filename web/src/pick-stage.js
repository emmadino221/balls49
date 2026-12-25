// The night stadium behind the pick videos: a slow camera move, a moving crowd with camera flashes,
// floodlights, drifting haze, dust in the light and a sweep of light between scenes. Everything depends only on the time given.
import wide from './assets/stadium/wide.webp';
import wideSoft from './assets/stadium/wide-soft.webp';
import tall from './assets/stadium/tall.webp';
import tallSoft from './assets/stadium/tall-soft.webp';

const FILES = { horizontal: [wide, wideSoft], vertical: [tall, tallSoft] };
// Where the floodlights are in each picture, as parts of its width and height.
const LAMPS = { horizontal: [[.145, .12], [.8, .17]], vertical: [[.115, .27], [.875, .3]] };
// How strong the lamps shine: weaker in tall videos, where the title is in front of them. Wide videos
// show the picture a little to the right, so the right lamp is not behind the words.
const SHINE = { horizontal: .8, vertical: .42 }, ASIDE = { horizontal: .042, vertical: 0 };
// The two rows of stands with people in them, from top to bottom, as parts of each picture's height.
const STANDS = { horizontal: [[.335, .415], [.535, .628]], vertical: [[.4, .462], [.545, .588]] };
const DUST = 46, FANS = 3, FLASHES = 22;

const clamp = value => Math.max(0, Math.min(1, value));
const ease = value => 1 - Math.pow(1 - clamp(value), 3);
const chance = seed => { const value = Math.sin(seed * 127.1) * 43758.5453; return value - Math.floor(value); };

async function picture(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('The stadium picture could not be loaded. Refresh the page and try again.');
  return createImageBitmap(await response.blob());
}

let loading = null;
export function loadStage() {
  loading ||= Promise.all(Object.entries(FILES).map(async ([format, urls]) => [format, await Promise.all(urls.map(picture))]))
    .then(Object.fromEntries).catch(error => { loading = null; throw error; });
  return loading;
}

// Soft round lights are drawn once and reused, which is much faster than blurring every frame.
const glows = {};
export function glow(ctx, x, y, size, color, strength = 1) {
  if (!glows[color]) {
    const canvas = glows[color] = document.createElement('canvas'), g = canvas.getContext('2d');
    canvas.width = canvas.height = 256;
    const light = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    [[0, 1], [.25, .5], [.55, .14], [1, 0]].forEach(([at, alpha]) => light.addColorStop(at, `rgba(${color}, ${alpha})`));
    g.fillStyle = light; g.fillRect(0, 0, 256, 256);
  }
  const before = ctx.globalAlpha;
  ctx.globalAlpha = before * strength;
  ctx.drawImage(glows[color], x - size / 2, y - size / 2, size, size);
  ctx.globalAlpha = before;
}

// Fans who bob up and down: patches of the crowd cut from the picture, in groups that move apart.
const crowds = {};
function crowd(picture, format) {
  if (crowds[format]?.picture === picture) return crowds[format].groups;
  const { width: w, height: h } = picture, u = Math.min(w, h) / 1080;
  const groups = Array.from({ length: FANS }, (_, group) => STANDS[format].map(([top, bottom], row) => {
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d'), y = Math.round(top * h), size = Math.round((bottom - top) * h);
    canvas.width = w; canvas.height = size;
    // Soft spots, kept inside the row, say which people belong to this group.
    const count = Math.round(w / (15 * u));
    for (let i = 0; i < count; i++) {
      const seed = i + group * 1000 + row * 5000, spot = (9 + 9 * chance(seed + .3)) * u;
      glow(g, chance(seed) * w, spot + chance(seed + .6) * Math.max(0, size - spot * 2), spot * 2, '255, 255, 255', 1);
      glow(g, chance(seed) * w, spot + chance(seed + .6) * Math.max(0, size - spot * 2), spot * 2, '255, 255, 255', 1);
    }
    g.globalCompositeOperation = 'source-in'; g.drawImage(picture, 0, y, w, size, 0, 0, w, size);
    return { canvas, y };
  }));
  crowds[format] = { picture, groups };
  return groups;
}

// A strip of cloud whose two ends join, so it can drift past for as long as the video lasts.
let cloud = null;
function haze() {
  if (cloud) return cloud;
  cloud = document.createElement('canvas'); cloud.width = 1024; cloud.height = 256;
  const g = cloud.getContext('2d');
  for (let i = 0; i < 40; i++) {
    const size = 70 + 130 * chance(i + .2), x = chance(i + .5) * 1024, y = size / 2 + chance(i + .8) * (256 - size);
    [-1024, 0, 1024].forEach(shift => glow(g, x + shift, y, size, '150, 196, 190', .35 + .4 * chance(i + .9)));
  }
  return cloud;
}

// The lights are all soft, so they are drawn on a canvas half the size and added in one go.
const HALF = .5;
let lights = null;
function lightLayer(w, h) {
  if (lights?.canvas.width !== w * HALF || lights.canvas.height !== h * HALF) {
    const canvas = document.createElement('canvas');
    canvas.width = w * HALF; canvas.height = h * HALF;
    lights = canvas.getContext('2d');
  }
  lights.setTransform(1, 0, 0, 1, 0, 0); lights.globalCompositeOperation = 'source-over'; lights.globalAlpha = 1;
  lights.fillStyle = '#000'; lights.fillRect(0, 0, w * HALF, h * HALF);
  lights.scale(HALF, HALF); lights.globalCompositeOperation = 'lighter';
  return lights;
}

export function drawStage(ctx, w, h, t, { stage, format, scene, inside, length, last }) {
  const [sharp, soft] = stage[format], u = Math.min(w, h) / 1080, part = clamp(inside / length), way = scene % 2 ? 1 : -1;
  // The camera drifts one way in one scene and back in the next, and pushes in as each scene begins.
  const zoom = 1.12 + (way > 0 ? part : 1 - part) * .07 + (scene ? (1 - ease(inside / .7)) * .12 : (1 - ease(t / 2.2)) * .16);
  const camera = g => { g.translate(w / 2 + ASIDE[format] * w + way * (part - .5) * 46 * u, h * .45); g.scale(zoom, zoom); g.translate(-w / 2, -h * .45); };
  // The crowd is sharp at first, then falls out of focus behind the teams.
  const blur = scene === 0 ? clamp((inside - .5) / .9) * .25 : last ? .75 : .55 + .45 * clamp(inside / .5);
  ctx.save(); camera(ctx);
  if (blur < 1) {
    ctx.drawImage(sharp, 0, 0, w, h);
    crowd(sharp, format).forEach((rows, group) => rows.forEach(({ canvas, y }, row) => {
      const jump = Math.abs(Math.sin(t * (3.1 + group * .55) + group * 2.1 + row)) * (row ? 7 : 4) * u, sway = Math.sin(t * 1.3 + group * 2 + row) * 2 * u;
      ctx.drawImage(canvas, sway, y / sharp.height * h - jump, w, canvas.height / sharp.height * h);
    }));
  }
  if (blur > 0) { ctx.globalAlpha = blur; ctx.drawImage(soft, 0, 0, w, h); }
  ctx.restore();
  // Darker edges and floor keep the eye, and the words, in the middle.
  const edges = ctx.createRadialGradient(w / 2, h * .45, Math.min(w, h) * .3, w / 2, h * .5, Math.hypot(w, h) * .56);
  edges.addColorStop(0, 'rgba(2, 12, 8, .22)'); edges.addColorStop(1, 'rgba(1, 7, 5, .82)');
  ctx.fillStyle = edges; ctx.fillRect(0, 0, w, h);

  const g = lightLayer(w, h);
  g.save(); camera(g);
  LAMPS[format].forEach(([x, y], index) => {
    const flicker = Math.sin(t * 2.3 + index * 2), burst = scene ? (1 - ease(inside / .5)) * .3 : (1 - ease(t / 1.1)) * .5, power = (.8 + .12 * flicker) * SHINE[format];
    glow(g, x * w, y * h, 1050 * u, '176, 214, 226', (.24 + .05 * flicker + burst) * SHINE[format]);
    glow(g, x * w, y * h, 230 * u, '255, 255, 250', .62 * power); glow(g, x * w, y * h, 560 * u, '170, 214, 226', .3 * power);
    // A thin flare like a film lens gives.
    g.save(); g.translate(x * w, y * h); g.scale(1, .018); glow(g, 0, 0, 1500 * u, '190, 226, 240', .55 * power); g.restore();
    // Two beams swing slowly down from each bank of lights.
    for (let i = 0; i < 2; i++) {
      const lean = (index ? 1 : -1) * (.5 + i * .42) + .13 * Math.sin(t * .55 + index * 3 + i * 1.7);
      g.save(); g.translate(x * w, y * h); g.rotate(lean);
      const long = 1500 * u, beam = g.createLinearGradient(0, 0, 0, long);
      beam.addColorStop(0, 'rgba(190, 224, 232, .024)'); beam.addColorStop(1, 'rgba(190, 224, 232, 0)');
      g.fillStyle = beam;
      // Narrower and narrower layers make the edges of a beam soft.
      for (let layer = 6; layer > 0; layer--) { const foot = 40 * layer * u; g.beginPath(); g.moveTo(-4 * layer * u, 0); g.lineTo(4 * layer * u, 0); g.lineTo(foot, long); g.lineTo(-foot, long); g.fill(); }
      g.restore();
    }
  });
  // Phones and cameras flash in the stands, each in its own time and a new place every time.
  for (let i = 0; i < FLASHES; i++) {
    const every = 1.1 + 1.5 * chance(i + 200), turn = Math.floor(t / every + chance(i + 230)), age = (t / every + chance(i + 230) - turn) * every;
    if (age > .34) continue;
    const seed = i * 31 + turn * 7.7, [top, bottom] = STANDS[format][chance(seed + .1) < .4 ? 0 : 1];
    const x = chance(seed + .4) * w, y = (top + (bottom - top) * (.1 + .8 * chance(seed + .7))) * h, power = age < .04 ? age / .04 : Math.pow(1 - (age - .04) / .3, 2);
    glow(g, x, y, (26 + 30 * blur) * u, '255, 255, 255', power); glow(g, x, y, 130 * u, '190, 220, 255', .5 * power);
  }
  g.restore();
  // Two layers of haze drift past at different speeds.
  [[.2, .5, 1.5, 74, .15], [.4, .42, 2.1, -46, .13]].forEach(([top, tall, long, speed, strength]) => {
    const wide = Math.max(w, h) * long, from = ((t * speed * u) % wide + wide) % wide;
    g.globalAlpha = strength;
    for (let x = from - wide; x < w; x += wide) g.drawImage(haze(), x, top * h, wide, tall * h);
    g.globalAlpha = 1;
  });
  for (let i = 0; i < 3; i++) glow(g, (((chance(i + 9) + t * (.012 + .008 * i)) % 1.5) - .25) * w, (.45 + .15 * i) * h, (1000 + 300 * i) * u, '96, 140, 124', .08);
  for (let i = 0; i < DUST; i++) {
    const near = chance(i + 40), rise = (chance(i) + t * (.018 + near * .05)) % 1, x = chance(i + 80) * w + Math.sin(t * .8 + i) * 34 * u;
    glow(g, x, h * (1.05 - rise * 1.1), (8 + near * near * 34) * u, i % 3 ? '214, 236, 232' : '255, 205, 80', (.2 + .4 * chance(i + 120)) * Math.sin(Math.PI * rise));
  }
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(g.canvas, 0, 0, w, h); ctx.restore();
}

// Drawn over everything as a scene begins: a band of light crosses the picture.
export function lightSweep(ctx, w, h, inside, strength = 1) {
  const part = inside / .55;
  if (part >= 1) return;
  const x = (-.35 + part * 1.7) * w, wide = Math.max(w, h) * .34;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = `rgba(214, 240, 232, ${.3 * strength * Math.pow(1 - part, 3)})`; ctx.fillRect(0, 0, w, h);
  ctx.transform(1, 0, -.35, 1, h * .17, 0);
  const band = ctx.createLinearGradient(x - wide / 2, 0, x + wide / 2, 0);
  [[0, 0], [.42, .16], [.5, .75], [.56, .22], [1, 0]].forEach(([at, alpha]) => band.addColorStop(at, `rgba(255, ${226 + at * 10}, 160, ${alpha * strength * (1 - part * .5)})`));
  ctx.fillStyle = band; ctx.fillRect(x - wide / 2, 0, wide, h);
  ctx.restore();
}
