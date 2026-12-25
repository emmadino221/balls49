// The presenter in the pick videos: a made-up person (the pictures were made with AI). The pictures
// all line up, so the mouth and eyes are laid over the body and only the arm changes when he points.
import rest from './assets/presenter/rest.webp';
import point from './assets/presenter/point.webp';
import surprised from './assets/presenter/surprised.webp';
import mouthSmall from './assets/presenter/mouth-small.webp';
import mouthRound from './assets/presenter/mouth-round.webp';
import mouthWide from './assets/presenter/mouth-wide.webp';
import eyesClosed from './assets/presenter/eyes-closed.webp';
import { mouthAt, SPEECH_RATE } from './pick-speech.js';

const FILES = { rest, point, surprised, small: mouthSmall, round: mouthRound, wide: mouthWide, eyes: eyesClosed };
const HEAD = { x: 453, top: 31 }, MOUTH = [322, 266], EYES = [344.4, 187.6]; // places in the 930 x 1222 pictures

let loading = null;
export function loadPresenter() {
  loading ||= Promise.all(Object.entries(FILES).map(async ([name, url]) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error('The presenter could not be loaded. Refresh the page, or turn the presenter off.');
    return [name, await createImageBitmap(await response.blob())];
  })).then(Object.fromEntries).catch(error => { loading = null; throw error; });
  return loading;
}

// A blink about every three seconds, never at a perfectly even pace.
const blinking = t => { const turn = Math.floor(t / 3.1), at = .6 + (turn * 7 % 5) * .42; return t - turn * 3.1 > at && t - turn * 3.1 < at + .13; };

// `pointing` runs from 0 (arms down) to 1. The head is centred on x with its top at y.
export function drawPresenter(ctx, images, { x, y, scale }, t, { track, pointing }) {
  const shapes = [null, images.small, images.round, images.wide], mouth = shapes[mouthAt(track, t)], before = shapes[mouthAt(track, t - 1 / SPEECH_RATE)], bottom = images.rest.height - 40;
  ctx.save();
  ctx.translate(x, y - HEAD.top * scale); ctx.scale(scale, scale);
  // Small movements around the feet of the picture keep him alive between the words.
  ctx.translate(0, bottom); ctx.rotate(.007 * Math.sin(t * 1.7) + .004 * Math.sin(t * 2.9 + 1)); ctx.scale(1, 1 + .004 * Math.sin(t * 2.1) + .012 * Math.sin(Math.PI * pointing)); ctx.translate(-HEAD.x, -bottom);
  if (pointing < 1) ctx.drawImage(images.rest, 0, 0);
  if (pointing > 0) { ctx.globalAlpha = pointing; ctx.drawImage(images.point, 0, 0); ctx.globalAlpha = 1; }
  // The step after a change shows both shapes, so the mouth moves instead of jumping.
  if (before) { ctx.globalAlpha = mouth ? 1 : .5; ctx.drawImage(before, ...MOUTH); }
  if (mouth) { ctx.globalAlpha = mouth === before ? 1 : .6; ctx.drawImage(mouth, ...MOUTH); }
  ctx.globalAlpha = 1;
  if (blinking(t)) ctx.drawImage(images.eyes, ...EYES);
  ctx.restore();
}

export function drawSurprised(ctx, images, { x, y, scale }) {
  ctx.drawImage(images.surprised, x - HEAD.x * scale, y - HEAD.top * scale, images.surprised.width * scale, images.surprised.height * scale);
}
