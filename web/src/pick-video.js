// Draws the pick videos frame by frame on a canvas. Everything depends only on the time given,
// so the preview and the saved file show the same thing.
import { drawPresenter, drawSurprised } from './pick-presenter.js';
import { drawStage, glow, lightSweep, loadStage } from './pick-stage.js';

const GREEN = '#0b5c36', DEEP = '#084a2b', YELLOW = '#ffd23f', INK = '#1d1a05', WHITE = '#ffffff', SOFT = '#dcebe2';
const FONT = "Archivo, 'Segoe UI', sans-serif";
const INTRO = 2.4, OUTRO = 3;
export const FRAME_RATE = 30;
export const FORMATS = {
  vertical: { width: 1080, height: 1920, label: 'Vertical', use: 'TikTok, Instagram Reels and YouTube Shorts' },
  horizontal: { width: 1920, height: 1080, label: 'Horizontal', use: 'YouTube' },
};

// Vertical clips stay under 30 seconds; horizontal ones give each match more time.
const matchSeconds = (format, count) => format === 'vertical' ? Math.max(2.4, Math.min(3.6, 24 / count)) : 4.6;

// When each scene starts. With a voice, a scene lasts until its lines have been read and each pick
// appears as it is said. `clips` are in the order of voiceLines() in pick-sound.js.
export function timeline(format, count, clips = []) {
  const long = index => clips[index] ? clips[index].audio.length / clips[index].rate : 0, talking = clips.length > 0;
  const scenes = [], starts = [];
  let at = 0;
  const add = (length, pickAt) => { scenes.push({ start: at, length, pickAt }); at += length; };
  if (talking) starts.push(.3);
  add(Math.max(INTRO, talking ? long(0) + .7 : 0));
  for (let i = 0; i < count; i++) {
    if (!talking) { add(matchSeconds(format, count), .5); continue; }
    const teams = long(1 + i * 2), pick = long(2 + i * 2), pickAt = .3 + teams + .1;
    starts.push(at + .3, at + pickAt);
    add(pickAt + pick + .55, pickAt);
  }
  if (talking) starts.push(at + .3);
  add(Math.max(OUTRO, talking ? long(clips.length - 1) + 1.3 : 0));
  return { scenes, total: at, clips: clips.map((clip, index) => ({ ...clip, start: starts[index] })) };
}

const clamp = value => Math.max(0, Math.min(1, value));
const ease = value => 1 - Math.pow(1 - clamp(value), 3);
const initials = name => String(name).split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();

function text(ctx, value, x, y, size, { color = WHITE, weight = 700, align = 'center', width = Infinity } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  const wide = ctx.measureText(value).width;
  if (wide > width) ctx.font = `${weight} ${Math.floor(size * width / wide)}px ${FONT}`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

// Long club names go on two lines before they are made smaller.
function name(ctx, value, x, y, size, width) {
  ctx.font = `700 ${size}px ${FONT}`;
  const words = value.split(' ');
  if (ctx.measureText(value).width <= width || words.length < 2) return text(ctx, value, x, y, size, { width });
  const half = Math.ceil(words.length / 2);
  text(ctx, words.slice(0, half).join(' '), x, y - size * .55, size, { width });
  text(ctx, words.slice(half).join(' '), x, y + size * .55, size, { width });
}

function box(ctx, x, y, width, height, radius, color) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, width, height, radius); ctx.fill();
}

// A football pitch seen from above, very faint.
function pitch(ctx, w, h) {
  ctx.fillStyle = GREEN; ctx.fillRect(0, 0, w, h);
  const tall = h > w, stripes = 10;
  ctx.fillStyle = 'rgba(8, 74, 43, .55)';
  for (let i = 0; i < stripes; i += 2) tall ? ctx.fillRect(0, h / stripes * i, w, h / stripes) : ctx.fillRect(w / stripes * i, 0, w / stripes, h);
  ctx.strokeStyle = 'rgba(255, 255, 255, .13)'; ctx.lineWidth = 5;
  const edge = 44, short = Math.min(w, h);
  ctx.strokeRect(edge, edge, w - edge * 2, h - edge * 2);
  ctx.beginPath();
  if (tall) { ctx.moveTo(edge, h / 2); ctx.lineTo(w - edge, h / 2); } else { ctx.moveTo(w / 2, edge); ctx.lineTo(w / 2, h - edge); }
  ctx.stroke();
  ctx.beginPath(); ctx.arc(w / 2, h / 2, short * .19, 0, Math.PI * 2); ctx.stroke();
  const long = short * .54, deep = short * .2;
  if (tall) { ctx.strokeRect((w - long) / 2, edge, long, deep); ctx.strokeRect((w - long) / 2, h - edge - deep, long, deep); }
  else { ctx.strokeRect(edge, (h - long) / 2, deep, long); ctx.strokeRect(w - edge - deep, (h - long) / 2, deep, long); }
}

function crest(ctx, image, team, x, y, size) {
  ctx.fillStyle = WHITE; ctx.beginPath(); ctx.arc(x, y, size / 2, 0, Math.PI * 2); ctx.fill();
  if (!image) return text(ctx, initials(team), x, y, size * .34, { color: GREEN });
  const scale = size * .64 / Math.max(image.width, image.height);
  ctx.drawImage(image, x - image.width * scale / 2, y - image.height * scale / 2, image.width * scale, image.height * scale);
}

function logo(ctx, x, y, size, align = 'center') {
  ctx.font = `800 ${size}px ${FONT}`;
  const parts = [['emmy', WHITE], ['-', YELLOW], ['bet', WHITE]], widths = parts.map(([part]) => ctx.measureText(part).width);
  let left = align === 'left' ? x : x - widths.reduce((a, b) => a + b, 0) / 2;
  parts.forEach(([part, color], index) => { text(ctx, part, left, y, size, { color, weight: 800, align: 'left' }); left += widths[index]; });
}

// With a presenter, a wide video keeps him on the left and a tall one has him under the pick.
const PRESENTER = { vertical: { x: 540, y: 1135, scale: .97 }, horizontal: { x: 405, y: 165, scale: 1 } };
const areaOf = (w, h, u, presenter) => presenter && w > h ? { cx: 1355 * u, width: 1010 * u } : { cx: w / 2, width: w * .84 };
// Lands a little past its place and settles back.
const land = value => { const part = clamp(value) - 1; return 1 + 2.4 * part ** 3 + 1.4 * part ** 2; };

function gold(ctx, y, size) {
  const shine = ctx.createLinearGradient(0, y - size * .45, 0, y + size * .45);
  shine.addColorStop(0, '#fff6cf'); shine.addColorStop(.45, YELLOW); shine.addColorStop(1, '#dc9a14');
  return shine;
}

// Words over the stadium get a soft dark edge so they stay readable in front of the lights.
function shaded(ctx, u, draw) {
  ctx.save(); ctx.shadowColor = 'rgba(0, 8, 5, .9)'; ctx.shadowBlur = 20 * u; ctx.shadowOffsetY = 5 * u;
  draw(); ctx.restore();
}

// A club badge on a lit silver disc with a gold rim. `shine` runs from 0 to 1 as light crosses it.
function medal(ctx, image, team, x, y, size, shine = 1) {
  glow(ctx, x, y + size * .1, size * 2.1, '0, 10, 6', .9);
  const disc = ctx.createRadialGradient(x - size * .15, y - size * .22, size * .05, x, y, size * .56);
  disc.addColorStop(0, '#ffffff'); disc.addColorStop(.62, '#eef3f0'); disc.addColorStop(1, '#a9bab2');
  ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(x, y, size / 2, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = size * .035; ctx.strokeStyle = gold(ctx, y, size); ctx.stroke();
  if (!image) text(ctx, initials(team), x, y, size * .34, { color: GREEN });
  else {
    const scale = size * .66 / Math.max(image.width, image.height);
    ctx.drawImage(image, x - image.width * scale / 2, y - image.height * scale / 2, image.width * scale, image.height * scale);
  }
  if (shine <= 0 || shine >= 1) return;
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, size / 2, 0, Math.PI * 2); ctx.clip();
  const at = x + (shine * 2.4 - 1.2) * size, band = ctx.createLinearGradient(at - size * .3, y - size * .1, at + size * .3, y + size * .1);
  band.addColorStop(0, 'rgba(255, 255, 255, 0)'); band.addColorStop(.5, 'rgba(255, 255, 255, .8)'); band.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = band; ctx.fillRect(x - size / 2, y - size / 2, size, size); ctx.restore();
}

// Draws something larger or smaller around its own middle.
function zoomed(ctx, x, y, scale, draw) { ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.translate(-x, -y); draw(); ctx.restore(); }

function intro(ctx, w, h, t, video) {
  const u = Math.min(w, h) / 1080, tall = h > w, middle = h * (tall ? video.presenter ? .33 : .42 : .47), { cx, width } = areaOf(w, h, u, video.presenter);
  ctx.globalAlpha = ease((t - .1) / .5);
  shaded(ctx, u, () => logo(ctx, cx, middle - 262 * u, 74 * u));
  const [first, ...rest] = video.title.toUpperCase().split(' ');
  [[first, middle - 110 * u, .2, WHITE], [rest.join(' '), middle + 42 * u, .38, null]].forEach(([line, y, from, color]) => {
    const seen = clamp((t - from) / .45);
    ctx.globalAlpha = ease(seen * 1.4);
    zoomed(ctx, cx, y, 1.55 - .55 * land(seen), () => shaded(ctx, u, () => text(ctx, line, cx, y, 158 * u, { color: color || gold(ctx, y, 158 * u), weight: 800, width })));
  });
  ctx.globalAlpha = ease((t - .75) / .4);
  shaded(ctx, u, () => text(ctx, video.subtitle, cx, middle + 160 * u, 56 * u, { weight: 600, width }));
  // The first few club badges line up under the title.
  const teams = video.matches.slice(0, tall || video.presenter ? 3 : 5).flatMap(m => [[m.homeImage, m.home], [m.awayImage, m.away]]), size = 128 * u, gap = 22 * u;
  const left = cx - (teams.length * size + (teams.length - 1) * gap) / 2 + size / 2;
  teams.forEach(([image, team], index) => {
    const seen = clamp((t - .85 - index * .08) / .4), x = left + index * (size + gap), y = middle + 292 * u;
    ctx.globalAlpha = ease(seen);
    if (seen > 0) zoomed(ctx, x, y, .4 + .6 * land(seen), () => medal(ctx, image, team, x, y, size, (t - 1.5 - index * .08) / .6));
  });
  ctx.globalAlpha = 1;
}

function progress(ctx, w, y, count, index, part, u) {
  const side = 90 * u, gap = 10 * u, each = (w - side * 2 - gap * (count - 1)) / count;
  for (let i = 0; i < count; i++) {
    box(ctx, side + i * (each + gap), y, each, 6 * u, 3 * u, 'rgba(255, 255, 255, .22)');
    const done = i < index ? 1 : i === index ? part : 0;
    if (done > 0) box(ctx, side + i * (each + gap), y, Math.max(6 * u, each * done), 6 * u, 3 * u, YELLOW);
  }
}

// The pick on dark glass with a gold edge. It opens from the middle and a bar fills to the percentage.
function pickPanel(ctx, u, { x, y, width, height }, match, since, stacked) {
  const open = ease(since / .4), count = ease((since - .12) / .9), number = `${Math.round(match.probability * count)}%`, shown = width * open;
  glow(ctx, x + width / 2, y + height / 2, width * 1.25, '255, 196, 40', .3 * open + .35 * (1 - ease(since / .8)));
  ctx.save(); ctx.beginPath(); ctx.roundRect(x + (width - shown) / 2, y, shown, height, 14 * u); ctx.clip();
  const glass = ctx.createLinearGradient(0, y, 0, y + height);
  glass.addColorStop(0, 'rgba(12, 62, 39, .95)'); glass.addColorStop(1, 'rgba(3, 22, 14, .96)');
  ctx.fillStyle = glass; ctx.fillRect(x, y, width, height);
  if (stacked) {
    text(ctx, 'Our pick', x + width / 2, y + 52 * u, 40 * u, { weight: 600, color: SOFT });
    text(ctx, match.pick, x + width / 2, y + 128 * u, 78 * u, { weight: 800, width: width - 70 * u });
    text(ctx, number, x + width / 2, y + 236 * u, 124 * u, { color: gold(ctx, y + 236 * u, 124 * u), weight: 800 });
  } else {
    text(ctx, 'Our pick', x + 46 * u, y + 62 * u, 40 * u, { weight: 600, align: 'left', color: SOFT });
    text(ctx, match.pick, x + 46 * u, y + 138 * u, 76 * u, { weight: 800, align: 'left', width: width - 440 * u });
    text(ctx, number, x + width - 40 * u, y + height / 2, 146 * u, { color: gold(ctx, y + height / 2, 146 * u), weight: 800, align: 'right' });
  }
  ctx.fillStyle = 'rgba(255, 255, 255, .14)'; ctx.fillRect(x, y + height - 14 * u, width, 14 * u);
  ctx.fillStyle = YELLOW; ctx.fillRect(x, y + height - 14 * u, width * match.probability / 100 * count, 14 * u);
  // Light runs across the glass once it is open, and again every few seconds.
  const run = ((since - .35) % 3.2) / .8;
  if (since > .35 && run < 1) {
    const at = x + (run * 1.5 - .25) * width, band = ctx.createLinearGradient(at - 130 * u, y, at + 130 * u, y + 60 * u);
    band.addColorStop(0, 'rgba(255, 255, 255, 0)'); band.addColorStop(.5, 'rgba(255, 246, 214, .3)'); band.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = band; ctx.fillRect(x, y, width, height);
  }
  ctx.restore();
  ctx.strokeStyle = gold(ctx, y + height / 2, height); ctx.lineWidth = 4 * u;
  ctx.beginPath(); ctx.roundRect(x + (width - shown) / 2, y, shown, height, 14 * u); ctx.stroke();
}

function matchScene(ctx, w, h, t, length, match, pickAt, presenter) {
  const u = Math.min(w, h) / 1080, tall = h > w, beside = presenter && !tall, above = presenter && tall, { cx, width: room } = areaOf(w, h, u, presenter);
  const enter = ease(t / .45), leave = clamp((length - t) / .16);
  ctx.globalAlpha = ease((t - .1) / .4) * leave;
  const top = above ? 358 * u : tall ? 400 * u : 205 * u;
  shaded(ctx, u, () => {
    text(ctx, match.league, cx, top, 52 * u, { color: YELLOW, weight: 800, width: room });
    text(ctx, match.when, cx, top + 60 * u, 42 * u, { weight: 600, width: room });
  });

  // The badges fly in from both sides and meet with a burst of light.
  const size = (above ? 262 : tall ? 296 : beside ? 280 : 290) * u, row = above ? 590 * u : tall ? 745 * u : 455 * u, spread = tall ? 245 * u : beside ? 275 * u : 440 * u;
  const slide = (1 - land(t / .5)) * w * .42, meet = clamp((t - .28) / .6), names = (tall ? 440 : beside ? 500 : 760) * u, under = row + size / 2 + (above ? 66 : 74) * u, big = (above ? 54 : 60) * u;
  ctx.globalAlpha = enter * leave;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  glow(ctx, cx, row, (700 + 900 * meet) * u, '255, 214, 110', meet > 0 ? .85 * (1 - meet) + .16 : 0); ctx.restore();
  const beat = 1 + .012 * Math.sin(t * 2.4);
  zoomed(ctx, cx - spread - slide, row, beat, () => medal(ctx, match.homeImage, match.home, cx - spread - slide, row, size, (t - .55) / .7));
  zoomed(ctx, cx + spread + slide, row, beat, () => medal(ctx, match.awayImage, match.away, cx + spread + slide, row, size, (t - .7) / .7));
  shaded(ctx, u, () => {
    zoomed(ctx, cx, row, 2.4 - 1.4 * land((t - .22) / .35), () => { ctx.globalAlpha = ease((t - .22) / .2) * leave; text(ctx, 'VS', cx, row, 88 * u, { color: gold(ctx, row, 88 * u), weight: 800 }); });
    ctx.globalAlpha = ease((t - .3) / .35) * leave;
    name(ctx, match.home, cx - spread, under, big, names);
    name(ctx, match.away, cx + spread, under, big, names);
  });

  // The pick stays clear of the buttons TikTok and Reels put over the bottom of a video.
  const panel = above ? { x: 70 * u, y: 846 * u, width: w - 140 * u, height: 232 * u } : tall ? { x: 90 * u, y: 1120 * u, width: w - 180 * u, height: 340 * u }
    : { x: beside ? cx - room / 2 : w * .16, y: 760 * u, width: beside ? room : w * .68, height: 232 * u };
  if (t > pickAt) { ctx.globalAlpha = leave; pickPanel(ctx, u, panel, match, t - pickAt, tall && !above); }
  ctx.globalAlpha = 1;
}

function outro(ctx, w, h, t, video) {
  const u = Math.min(w, h) / 1080, middle = h * (h > w ? video.presenter ? .3 : .42 : .46), { cx, width } = areaOf(w, h, u, video.presenter);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; glow(ctx, cx, middle - 150 * u, 1100 * u, '255, 214, 110', .22); ctx.restore();
  ctx.globalAlpha = ease(t / .35);
  zoomed(ctx, cx, middle - 160 * u, 1.4 - .4 * land(t / .5), () => shaded(ctx, u, () => logo(ctx, cx, middle - 160 * u, 160 * u)));
  ctx.globalAlpha = ease((t - .25) / .4);
  shaded(ctx, u, () => text(ctx, 'See every pick and result', cx, middle + 14 * u, 66 * u, { width }));
  ctx.font = `800 58px ${FONT}`;
  const wide = Math.min(width, ctx.measureText(video.site).width * u + 90 * u), y = middle + 100 * u;
  ctx.globalAlpha = ease((t - .45) / .3);
  zoomed(ctx, cx, y + 60 * u, .7 + .3 * land((t - .45) / .4), () => {
    glow(ctx, cx, y + 60 * u, wide * 1.4, '255, 196, 40', .45);
    ctx.fillStyle = gold(ctx, y + 60 * u, 150 * u); ctx.beginPath(); ctx.roundRect(cx - wide / 2, y, wide, 120 * u, 12 * u); ctx.fill();
    text(ctx, video.site, cx, y + 62 * u, 58 * u, { color: INK, weight: 800, width: wide - 60 * u });
  });
  ctx.globalAlpha = ease((t - .6) / .4);
  shaded(ctx, u, () => {
    text(ctx, '18+. Estimates, not guarantees. Bet only what you can afford to lose.', cx, middle + 296 * u, 34 * u, { weight: 500, width });
    if (video.presenter) text(ctx, 'The presenter is made with AI.', cx, middle + 348 * u, 34 * u, { weight: 500, width });
  });
  ctx.globalAlpha = 1;
}

export function drawFrame(ctx, format, t, video, scenes, track) {
  const { width: w, height: h } = FORMATS[format], count = video.matches.length, u = Math.min(w, h) / 1080, tall = h > w;
  const scene = Math.max(0, scenes.findLastIndex(item => t >= item.start)), { start, length, pickAt } = scenes[scene], inside = t - start, last = scene > count;
  drawStage(ctx, w, h, t, { stage: video.stage, format, scene, inside, length, last });
  if (video.presenter) {
    // He comes up from below at the start and points while a pick, or the website, is on screen. The
    // camera goes a little closer in every other scene and pushes in slowly.
    const place = PRESENTER[format], from = last ? .5 : pickAt, pointing = scene === 0 ? 0 : clamp((inside - from) / .12) * (last ? 1 : clamp((length - inside) / .12));
    const y = place.y + (1 - ease((t - .1) / .8)) * 900, scale = place.scale * (1 + (scene % 2 ? 0 : .045) + .03 * clamp(inside / length));
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; glow(ctx, place.x, y + 260, 1250, '150, 205, 190', .34); ctx.restore();
    drawPresenter(ctx, video.presenter, { ...place, y, scale }, t, { track, pointing });
  }
  const floor = ctx.createLinearGradient(0, h * (tall ? .84 : .74), 0, h);
  floor.addColorStop(0, 'rgba(1, 8, 5, 0)'); floor.addColorStop(1, 'rgba(1, 8, 5, .88)');
  ctx.fillStyle = floor; ctx.fillRect(0, h * .7, w, h * .3);
  if (scene === 0) intro(ctx, w, h, inside, video);
  else if (last) outro(ctx, w, h, inside, video);
  else {
    shaded(ctx, u, () => logo(ctx, areaOf(w, h, u, video.presenter).cx, (tall ? 272 : 118) * u, 54 * u));
    progress(ctx, w, (tall ? 205 : 58) * u, count, scene - 1, inside / length, u);
    matchScene(ctx, w, h, inside, length, video.matches[scene - 1], pickAt, video.presenter);
  }
  if (scene) lightSweep(ctx, w, h, inside);
}

// The picture people see before they press play: the title and the badges of one match, large enough
// to read at the size of a phone list. YouTube's own size, and a full-screen cover for the rest.
export const THUMBNAILS = { vertical: { width: 1080, height: 1920 }, horizontal: { width: 1280, height: 720 } };
// Rays from behind the presenter, in the site's own greens.
function rays(ctx, w, h, x, y) {
  ctx.fillStyle = GREEN; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#12824c';
  for (let i = 0; i < 14; i++) {
    const angle = i / 14 * Math.PI * 2, far = w + h;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far); ctx.lineTo(x + Math.cos(angle + .22) * far, y + Math.sin(angle + .22) * far); ctx.fill();
  }
}

// A white card of picks, a little tilted, like a list pinned beside the presenter.
function pickCard(ctx, matches, { x, y, width, row, tilt, single }) {
  const pad = row * .12, height = row * matches.length + pad * 2;
  ctx.save(); ctx.translate(x + width / 2, y + height / 2); ctx.rotate(tilt); ctx.translate(-width / 2, -height / 2);
  box(ctx, 7, 9, width, height, 10, 'rgba(0, 0, 0, .35)'); box(ctx, 0, 0, width, height, 10, WHITE);
  matches.forEach((match, index) => {
    const top = pad + index * row, number = row * .35, side = row * .17;
    if (index) box(ctx, side, top - 1, width - side * 2, 2, 0, '#d5ddd8');
    ctx.font = `800 ${number}px ${FONT}`;
    const chance = `${Math.round(match.probability)}%`, taken = single ? side : ctx.measureText(chance).width + side * 2, room = width - taken - side;
    // Two long club names go on a line each instead of being squeezed into one.
    const teams = `${match.home} v ${match.away}`, small = { color: '#46534c', weight: 600, align: 'left', width: room };
    ctx.font = `600 ${row * .22}px ${FONT}`;
    const split = ctx.measureText(teams).width > room * 1.6;
    text(ctx, match.pick, side, top + row * (split ? .25 : .34), row * .28, { color: INK, weight: 800, align: 'left', width: room });
    if (split) { text(ctx, match.home, side, top + row * .55, row * .19, small); text(ctx, `v ${match.away}`, side, top + row * .79, row * .19, small); }
    else text(ctx, teams, side, top + row * .7, row * .22, small);
    if (!single) text(ctx, chance, width - side, top + row * .5, number, { color: GREEN, weight: 800, align: 'right' });
  });
  ctx.restore();
}

// With one match, its percentage gets the card on the other side.
function chanceCard(ctx, match, { x, y, width, row, tilt }) {
  const height = row * 1.24;
  ctx.save(); ctx.translate(x + width / 2, y + height / 2); ctx.rotate(tilt);
  box(ctx, 7 - width / 2, 9 - height / 2, width, height, 10, 'rgba(0, 0, 0, .35)'); box(ctx, -width / 2, -height / 2, width, height, 10, WHITE);
  text(ctx, `${Math.round(match.probability)}%`, 0, -height * .1, row * .62, { color: GREEN, weight: 800 });
  text(ctx, 'our estimate', 0, height * .3, row * .17, { color: '#46534c', weight: 600 });
  ctx.restore();
}

// Big yellow words with a dark edge, readable at the size of a phone list.
function shout(ctx, value, x, y, size, width) {
  ctx.font = `800 ${size}px ${FONT}`;
  const fit = Math.min(size, Math.floor(size * width / ctx.measureText(value).width));
  ctx.font = `800 ${fit}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#06130c'; ctx.lineWidth = fit * .24; ctx.strokeText(value, x, y);
  ctx.fillStyle = YELLOW; ctx.fillText(value, x, y);
}

function presenterThumbnail(ctx, format, video, lead) {
  const { width: w, height: h } = THUMBNAILS[format], tall = h > w;
  const matches = [video.matches[lead] || video.matches[0], ...video.matches.filter((_, index) => index !== lead)].slice(0, 6);
  const half = Math.ceil(matches.length / 2), single = matches.length === 1, sides = single ? [matches] : [matches.slice(0, half), matches.slice(half)];
  const teams = matches.slice(0, 3).flatMap(m => [[m.homeImage, m.home], [m.awayImage, m.away]]), words = video.title.toUpperCase();
  rays(ctx, w, h, w / 2, tall ? 1000 : 300);
  const card = tall ? { width: 485, row: single ? 230 : 112, y: 428 } : { width: 364, row: single ? 210 : 122, y: 166 };
  const edge = tall ? 28 : 16;
  sides.forEach((list, side) => pickCard(ctx, list, { ...card, single, x: side ? w - card.width - edge : edge, tilt: side ? .025 : -.025 }));
  if (single) chanceCard(ctx, matches[0], { ...card, x: w - card.width - edge, tilt: .025 });
  if (tall) {
    logo(ctx, w / 2, 230, 72);
    teams.forEach(([image, team], index) => crest(ctx, image, team, w / 2 + (index - (teams.length - 1) / 2) * 164, 340, 136));
    drawSurprised(ctx, video.presenter, { x: w / 2, y: 815, scale: .98 });
    const [first, ...rest] = words.split(' ');
    shout(ctx, first, w / 2, 1515, 180, 900); shout(ctx, rest.join(' '), w / 2, 1672, 180, 900);
    ctx.font = `700 50px ${FONT}`;
    const wide = Math.min(900, ctx.measureText(`${video.subtitle}. 18+`).width + 70);
    box(ctx, (w - wide) / 2, 1772, wide, 88, 10, WHITE); text(ctx, `${video.subtitle}. 18+`, w / 2, 1819, 50, { color: INK, width: wide - 60 });
  } else {
    const spots = teams.length > 2 ? teams.map((_, index) => index < teams.length / 2 ? 90 + index * 138 : w - 90 - (teams.length - 1 - index) * 138) : [180, w - 180];
    teams.forEach(([image, team], index) => crest(ctx, image, team, spots[index], 86, 126));
    drawSurprised(ctx, video.presenter, { x: w / 2, y: 20, scale: .63 });
    box(ctx, 0, 666, w, h - 666, 0, '#06130c');
    shout(ctx, words, w / 2, 598, 126, 1150);
    text(ctx, `${video.site}   18+`, w / 2, 695, 31, { color: WHITE, weight: 700 });
  }
}

export function drawThumbnail(ctx, format, video, lead = 0) {
  if (video.presenter) return presenterThumbnail(ctx, format, video, lead);
  const { width: w, height: h } = THUMBNAILS[format], tall = h > w, match = video.matches[lead] || video.matches[0];
  const [first, ...rest] = video.title.split(' '), lines = [first, rest.join(' ')], room = tall ? 900 : 620, align = tall ? 'center' : 'left', x = tall ? w / 2 : 64;
  pitch(ctx, w, h);
  ctx.font = `800 100px ${FONT}`;
  const size = Math.floor(Math.min(tall ? 210 : 150, ...lines.map(line => 100 * room / ctx.measureText(line).width)));
  const top = tall ? 560 : 262, badge = tall ? 430 : 330;
  logo(ctx, x, tall ? 370 : 110, tall ? 84 : 60, align);
  lines.forEach((line, index) => text(ctx, line, x, top + index * size * 1.02, size, { weight: 800, align }));
  if (tall) {
    crest(ctx, match.homeImage, match.home, 300, 1070, badge); crest(ctx, match.awayImage, match.away, 780, 1070, badge);
    name(ctx, match.home, 300, 1365, 62, 440); name(ctx, match.away, 780, 1365, 62, 440);
  } else { crest(ctx, match.homeImage, match.home, 882, 215, badge); crest(ctx, match.awayImage, match.away, 1084, 480, badge); }
  const label = tall ? 58 : 42, tag = { height: tall ? 124 : 86, y: tall ? 1480 : 510 };
  ctx.font = `700 ${label}px ${FONT}`;
  const wide = Math.min(room, ctx.measureText(video.subtitle).width + label * 1.5), left = tall ? (w - wide) / 2 : x;
  box(ctx, left, tag.y, wide, tag.height, 10, YELLOW);
  text(ctx, video.subtitle, left + wide / 2, tag.y + tag.height / 2 + 3, label, { color: INK, width: wide - label });
  text(ctx, '18+', x, tall ? 1720 : 642, tall ? 44 : 32, { color: SOFT, align });
}

async function loadCrest(id, base) {
  if (!id) return null;
  try {
    const response = await fetch(`${base}/public-crest?id=${encodeURIComponent(id)}`);
    return response.ok ? await createImageBitmap(await response.blob()) : null;
  } catch { return null; }
}

// Loads the font weights and club badges a video needs. Missing badges show the club's initials.
export async function prepareVideo(video, base) {
  await Promise.all([500, 600, 700, 800].map(weight => document.fonts.load(`${weight} 40px Archivo`))).catch(() => {});
  const stage = loadStage();
  stage.catch(() => {}); // reported by the await below
  const matches = await Promise.all(video.matches.map(async match => {
    const [homeImage, awayImage] = await Promise.all([loadCrest(match.homeId, base), loadCrest(match.awayId, base)]);
    return { ...match, homeImage, awayImage };
  }));
  return { ...video, matches, stage: await stage };
}

// Encodes the MP4 in the browser. The library is only loaded when a video is made. `sound` is the
// mixed track, or null for a silent video.
export async function createVideoFile(format, video, { scenes, total, track: mouth }, sound, onProgress, isCancelled) {
  const { AudioBufferSource, canEncodeAudio, Output, Mp4OutputFormat, BufferTarget, CanvasSource, canEncodeVideo } = await import('mediabunny');
  const { width, height } = FORMATS[format], bitrate = 10_000_000;
  if (!await canEncodeVideo('avc', { width, height, bitrate })) throw new Error('This browser cannot make MP4 videos. Use Chrome or Edge on a computer.');
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate });
  output.addVideoTrack(source, { frameRate: FRAME_RATE });
  let track = null;
  if (sound) {
    if (!await canEncodeAudio('aac')) throw new Error('This browser cannot add sound to MP4 videos. Use Chrome or Edge on Windows or Mac, or turn the voice and music off.');
    track = new AudioBufferSource({ codec: 'aac', bitrate: 192_000 });
    output.addAudioTrack(track);
  }
  await output.start();
  if (track) { await track.add(sound); track.close(); }
  const frames = Math.round(total * FRAME_RATE);
  for (let frame = 0; frame < frames; frame++) {
    if (isCancelled()) { await output.cancel(); return null; }
    drawFrame(ctx, format, frame / FRAME_RATE, video, scenes, mouth);
    await source.add(frame / FRAME_RATE, 1 / FRAME_RATE);
    if (frame % 15 === 0) onProgress(frame / frames);
  }
  await output.finalize();
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}
