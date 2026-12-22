// Draws the pick videos frame by frame on a canvas. Everything depends only on the time given,
// so the preview and the saved file show the same thing.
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

function intro(ctx, w, h, t, video) {
  const u = Math.min(w, h) / 1080, tall = h > w, middle = h * (tall ? .42 : .47), move = (1 - ease(t / .6)) * 90 * u;
  ctx.globalAlpha = ease(t / .4);
  logo(ctx, w / 2, middle - 250 * u + move, 84 * u);
  text(ctx, video.title, w / 2, middle - 60 * u + move, 132 * u, { weight: 800, width: w * .84 });
  text(ctx, video.subtitle, w / 2, middle + 68 * u + move, 58 * u, { color: SOFT, weight: 600, width: w * .84 });
  // The first few club badges line up under the title.
  const teams = video.matches.slice(0, tall ? 3 : 5).flatMap(m => [[m.homeImage, m.home], [m.awayImage, m.away]]), size = 122 * u, gap = 24 * u;
  const left = w / 2 - (teams.length * size + (teams.length - 1) * gap) / 2 + size / 2;
  teams.forEach(([image, team], index) => {
    const seen = ease((t - .45 - index * .07) / .4);
    ctx.globalAlpha = seen;
    crest(ctx, image, team, left + index * (size + gap), middle + 236 * u + (1 - seen) * 50 * u, size);
  });
  ctx.globalAlpha = 1;
}

function progress(ctx, w, y, count, index, part, u) {
  const side = 90 * u, gap = 10 * u, each = (w - side * 2 - gap * (count - 1)) / count;
  for (let i = 0; i < count; i++) {
    box(ctx, side + i * (each + gap), y, each, 8 * u, 4 * u, 'rgba(255, 255, 255, .25)');
    const done = i < index ? 1 : i === index ? part : 0;
    if (done > 0) box(ctx, side + i * (each + gap), y, Math.max(8 * u, each * done), 8 * u, 4 * u, YELLOW);
  }
}

function matchScene(ctx, w, h, t, length, match, pickAt) {
  const u = Math.min(w, h) / 1080, tall = h > w;
  const enter = ease(t / .5), pick = ease((t - pickAt) / .45), count = ease((t - pickAt - .1) / .8), leave = clamp((length - t) / .18);
  ctx.globalAlpha = enter * leave;
  const top = tall ? 400 * u : 215 * u;
  text(ctx, match.league, w / 2, top, 50 * u, { color: YELLOW, width: w * .8 });
  text(ctx, match.when, w / 2, top + 66 * u, 42 * u, { color: SOFT, weight: 600, width: w * .8 });

  const size = (tall ? 320 : 270) * u, row = tall ? 760 * u : 470 * u, spread = tall ? 245 * u : 470 * u, slide = (1 - enter) * 260 * u;
  crest(ctx, match.homeImage, match.home, w / 2 - spread - slide, row, size);
  crest(ctx, match.awayImage, match.away, w / 2 + spread + slide, row, size);
  text(ctx, 'v', w / 2, row, 72 * u, { color: SOFT });
  const nameWidth = tall ? 430 * u : 760 * u;
  name(ctx, match.home, w / 2 - spread - slide, row + size / 2 + 78 * u, 60 * u, nameWidth);
  name(ctx, match.away, w / 2 + spread + slide, row + size / 2 + 78 * u, 60 * u, nameWidth);

  // Yellow pick panel, clear of the buttons TikTok and Reels put over the bottom of a video.
  const panel = { x: 90 * u, width: w - 180 * u, height: (tall ? 330 : 210) * u, y: (tall ? 1130 : 790) * u };
  if (!tall) { panel.x = w * .14; panel.width = w * .72; }
  ctx.globalAlpha = pick * leave;
  ctx.save(); ctx.translate(0, (1 - pick) * 80 * u);
  box(ctx, panel.x, panel.y, panel.width, panel.height, 12 * u, YELLOW);
  const number = `${Math.round(match.probability * count)}%`;
  if (tall) {
    text(ctx, 'Our pick', w / 2, panel.y + 58 * u, 42 * u, { color: INK, weight: 600 });
    text(ctx, match.pick, w / 2, panel.y + 142 * u, 78 * u, { color: INK, weight: 800, width: panel.width - 70 * u });
    text(ctx, number, w / 2, panel.y + 250 * u, 104 * u, { color: DEEP, weight: 800 });
  } else {
    text(ctx, 'Our pick', panel.x + 50 * u, panel.y + 62 * u, 40 * u, { color: INK, weight: 600, align: 'left' });
    text(ctx, match.pick, panel.x + 50 * u, panel.y + 134 * u, 74 * u, { color: INK, weight: 800, align: 'left', width: panel.width - 400 * u });
    text(ctx, number, panel.x + panel.width - 50 * u, panel.y + panel.height / 2 + 6 * u, 132 * u, { color: DEEP, weight: 800, align: 'right' });
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

function outro(ctx, w, h, t, video) {
  const u = Math.min(w, h) / 1080, middle = h * (h > w ? .42 : .47), move = (1 - ease(t / .5)) * 70 * u;
  ctx.globalAlpha = ease(t / .35);
  logo(ctx, w / 2, middle - 170 * u + move, 150 * u);
  text(ctx, 'See every pick and result', w / 2, middle + 10 * u + move, 66 * u, { width: w * .84 });
  ctx.font = `700 52px ${FONT}`;
  const wide = Math.min(w * .84, ctx.measureText(video.site).width * u + 90 * u);
  box(ctx, w / 2 - wide / 2, middle + 90 * u + move, wide, 112 * u, 10 * u, YELLOW);
  text(ctx, video.site, w / 2, middle + 148 * u + move, 52 * u, { color: INK, width: wide - 60 * u });
  text(ctx, '18+. Estimates, not guarantees. Bet only what you can afford to lose.', w / 2, middle + 290 * u + move, 34 * u, { color: SOFT, weight: 500, width: w * .84 });
  ctx.globalAlpha = 1;
}

export function drawFrame(ctx, format, t, video, scenes) {
  const { width: w, height: h } = FORMATS[format], count = video.matches.length, u = Math.min(w, h) / 1080;
  pitch(ctx, w, h);
  const scene = Math.max(0, scenes.findLastIndex(item => t >= item.start)), { start, length, pickAt } = scenes[scene], inside = t - start;
  if (scene === 0) return intro(ctx, w, h, inside, video);
  if (scene > count) return outro(ctx, w, h, inside, video);
  const tall = h > w;
  logo(ctx, w / 2, (tall ? 285 : 118) * u, 56 * u);
  progress(ctx, w, (tall ? 210 : 62) * u, count, scene - 1, inside / length, u);
  matchScene(ctx, w, h, inside, length, video.matches[scene - 1], pickAt);
}

// The picture people see before they press play: the title and the badges of one match, large enough
// to read at the size of a phone list. YouTube's own size, and a full-screen cover for the rest.
export const THUMBNAILS = { vertical: { width: 1080, height: 1920 }, horizontal: { width: 1280, height: 720 } };
export function drawThumbnail(ctx, format, video, lead = 0) {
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
  const matches = await Promise.all(video.matches.map(async match => {
    const [homeImage, awayImage] = await Promise.all([loadCrest(match.homeId, base), loadCrest(match.awayId, base)]);
    return { ...match, homeImage, awayImage };
  }));
  return { ...video, matches };
}

// Encodes the MP4 in the browser. The library is only loaded when a video is made. `sound` is the
// mixed track, or null for a silent video.
export async function createVideoFile(format, video, { scenes, total }, sound, onProgress, isCancelled) {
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
    drawFrame(ctx, format, frame / FRAME_RATE, video, scenes);
    await source.add(frame / FRAME_RATE, 1 / FRAME_RATE);
    if (frame % 15 === 0) onProgress(frame / frames);
  }
  await output.finalize();
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}
