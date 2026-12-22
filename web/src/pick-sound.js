// The sound of the pick videos: a male voice reading the picks over music made here from scratch,
// so there is no recording whose owner could claim the video.
export const VOICES = { bryce: 'Bryce', norman: 'Norman', joe: 'Joe' };
const RATE = 48000;

const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const SPOKEN_NAMES = { "M'gladbach": 'Gladbach', 'Man United': 'Manchester United', 'Man City': 'Manchester City', 'Brighton Hove': 'Brighton' };
export const spoken = value => Object.entries(SPOKEN_NAMES).reduce((text, [from, to]) => text.replaceAll(from, to), value)
  .replace(/(\d)\.(\d)/g, (_, a, b) => `${DIGITS[a]} point ${DIGITS[b]}`)
  .replace(/^(\d+)-match/, (_, count) => `${DIGITS[count] || 'ten'} match`);

// "It's" is there because the voices say the first word of a line less clearly than the rest.
// One line for the title, two for each match (the teams, then the pick) and one for the end.
export const voiceLines = video => [
  video.combination ? `Here is our ${spoken(video.title)}.` : `Here are ${video.title} in football.`,
  ...video.matches.flatMap(m => [`It's ${spoken(m.home)} against ${spoken(m.away)}.`, `Our pick is ${spoken(m.pick)}.`]),
  'See every pick and result on our website. Eighteen plus only. Please bet responsibly.',
];

let worker = null;
const recorded = new Map(); // lines already read, so changing the shape or the music is quick
export function stopVoice() { worker?.terminate(); worker = null; }

// Resolves to one { audio, rate } clip per line. onProgress gets (part, downloading).
export function readAloud(lines, voice, onProgress) {
  const key = line => `${voice}|${line}`, missing = lines.filter(line => !recorded.has(key(line)));
  if (!missing.length) return Promise.resolve(lines.map(line => recorded.get(key(line))));
  worker ||= new Worker(new URL('./pick-voice-worker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    let done = 0;
    const fail = message => { stopVoice(); reject(new Error(`The voice could not be made: ${message} Turn the voice off or try again.`)); };
    worker.onerror = event => fail(event.message || 'it did not start.');
    worker.onmessage = ({ data }) => {
      if (data.error) fail(data.error);
      else if (data.loading !== undefined) onProgress(data.loading, true);
      else if (data.audio) { recorded.set(key(missing[data.index]), { audio: data.audio, rate: data.rate }); onProgress(++done / missing.length, false); }
      else if (data.done) resolve(lines.map(line => recorded.get(key(line))));
    };
    worker.postMessage({ lines: missing, voice });
  });
}

const note = midi => 440 * 2 ** ((midi - 69) / 12);
const CHORDS = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]]; // A minor, F, C, G
const BEAT = 60 / 116, BAR = BEAT * 4;

function noiseBuffer(ctx) {
  const buffer = ctx.createBuffer(1, RATE, RATE), data = buffer.getChannelData(0);
  let seed = 7;
  for (let i = 0; i < data.length; i++) { seed = seed * 16807 % 2147483647; data[i] = seed / 1073741824 - 1; }
  return buffer;
}

function instruments(ctx, out) {
  const noise = noiseBuffer(ctx);
  const tone = (type, frequency, at, length, volume, target, attack = .005) => {
    const source = ctx.createOscillator(), gain = ctx.createGain();
    source.type = type; source.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(volume, at + attack); gain.gain.exponentialRampToValueAtTime(.0008, at + length);
    source.connect(gain).connect(target); source.start(at); source.stop(at + length + .02);
    return source;
  };
  const hiss = (at, length, volume, type, frequency, pan = 0) => {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(), side = ctx.createStereoPanner();
    source.buffer = noise; source.loop = true; filter.type = type; filter.frequency.value = frequency; side.pan.value = pan;
    gain.gain.setValueAtTime(volume, at); gain.gain.exponentialRampToValueAtTime(.0008, at + length);
    source.connect(filter).connect(gain).connect(side).connect(out); source.start(at, at % .7); source.stop(at + length + .02);
  };
  return { noise, tone, hiss };
}

// Plays bars from `first` until `final`. Without drums, the sound opens up slowly towards the end.
function playBars(ctx, out, first, final, drums) {
  const { tone, hiss } = instruments(ctx, out);
  // Chords and plucks dip on every beat, which gives the music its bounce.
  const synths = ctx.createGain(), soft = ctx.createBiquadFilter();
  soft.type = 'lowpass'; soft.frequency.setValueAtTime(drums ? 3600 : 500, 0); if (!drums) soft.frequency.exponentialRampToValueAtTime(3600, final); soft.connect(synths).connect(out);
  const echo = ctx.createDelay(1), feedback = ctx.createGain(), wet = ctx.createGain();
  echo.delayTime.value = BEAT * .75; feedback.gain.value = .32; wet.gain.value = .3;
  echo.connect(feedback).connect(echo); echo.connect(wet).connect(synths);

  const count = Math.round((final - first) / BAR);
  for (let index = 0; index < count; index++) {
    const at = first + index * BAR, chord = CHORDS[((index - count) % 4 + 4) % 4];
    chord.forEach((midi, voice) => [-6, 6].forEach(cents => {
      const start = Math.max(0, at);
      if (at + BAR > start) tone('sawtooth', note(midi) * 2 ** (cents / 1200), start, at + BAR - start + .1, .045 - voice * .006, soft, .04);
    }));
    for (let step = 0; step < 8; step++) {
      const time = at + step * BEAT / 2, midi = chord[[0, 2, 1, 2, 0, 1, 2, 1][step]] + 12 + (step === 4 ? 12 : 0);
      if (time < 0) continue;
      tone('triangle', note(midi), time, .32, .11, soft); tone('triangle', note(midi), time, .3, .045, echo);
      if (!drums) continue;
      tone('sine', note(chord[0] - 24), time, BEAT * .46, step % 2 ? .3 : .2, out, .012); // bass
      tone('square', note(chord[0] - 12), time, BEAT * .3, .022, soft);
      hiss(time + BEAT / 4, .035, .035, 'highpass', 8500, .25); hiss(time, .045, step % 2 ? .075 : .04, 'highpass', 7500, -.2);
      if (step % 2) continue;
      const kick = tone('sine', 150, time, .26, .75, out, .002);
      kick.frequency.setValueAtTime(150, time); kick.frequency.exponentialRampToValueAtTime(46, time + .11);
      synths.gain.setValueAtTime(.42, time); synths.gain.linearRampToValueAtTime(1, time + BEAT * .7);
      if (step % 4 === 2) { hiss(time, .16, .24, 'bandpass', 1900); hiss(time + .012, .1, .14, 'bandpass', 2600); }
    }
  }
}

// Four bars with drums, made once and repeated: far quicker than making every bar of a long video.
// The bar before it is played too and cut off, so the echo of the last bar is already in the first.
async function makeLoop() {
  const length = Math.round(BAR * 4 * RATE), before = Math.round(BAR * RATE), ctx = new OfflineAudioContext(2, before + length, RATE);
  playBars(ctx, ctx.destination, 0, BAR * 5, true);
  const played = await ctx.startRendering(), loop = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: RATE });
  for (const side of [0, 1]) loop.copyToChannel(played.getChannelData(side).subarray(before), side);
  return loop;
}

// Upbeat sports-show music. The title gets chords and a rise; the drums come in with the first match.
async function playMusic(ctx, out, drop, end) {
  const { noise, tone, hiss } = instruments(ctx, out), final = end - 1.6;
  playBars(ctx, out, drop - Math.ceil(drop / BAR) * BAR, drop, false);
  const repeat = ctx.createBufferSource(), fade = ctx.createGain();
  repeat.buffer = await makeLoop(); repeat.loop = true; repeat.connect(fade).connect(out); repeat.start(drop); repeat.stop(final + .03);
  fade.gain.setValueAtTime(1, final); fade.gain.linearRampToValueAtTime(0, final + .03);
  // A rise into the first match, a hit when it lands and a last chord to close.
  const rise = ctx.createBufferSource(), sweep = ctx.createBiquadFilter(), swell = ctx.createGain(), from = Math.max(0, drop - 1.8);
  rise.buffer = noise; rise.loop = true; sweep.type = 'bandpass'; sweep.Q.value = 1.2;
  sweep.frequency.setValueAtTime(400, from); sweep.frequency.exponentialRampToValueAtTime(7000, drop);
  swell.gain.setValueAtTime(.0008, from); swell.gain.exponentialRampToValueAtTime(.16, drop); swell.gain.linearRampToValueAtTime(0, drop + .03);
  rise.connect(sweep).connect(swell).connect(out); rise.start(from); rise.stop(drop + .05);
  for (const at of [drop, final]) hiss(at, 1.3, .16, 'highpass', 5000);
  [33, 57, 64, 69, 72].forEach(midi => tone(midi < 40 ? 'sine' : 'triangle', note(midi), final, 1.55, midi < 40 ? .4 : .12, out));
}

// Mixes everything into one stereo track as long as the video. `clips` have a start time each.
export async function mixSoundtrack({ total, drop, clips, music }) {
  const ctx = new OfflineAudioContext(2, Math.ceil(total * RATE), RATE), master = ctx.createDynamicsCompressor();
  master.threshold.value = -10; master.ratio.value = 6; master.attack.value = .004; master.release.value = .12;
  master.connect(ctx.destination);
  if (clips.length) {
    const voice = ctx.createGain(), low = ctx.createBiquadFilter(), clear = ctx.createBiquadFilter(), even = ctx.createDynamicsCompressor();
    low.type = 'highpass'; low.frequency.value = 85; clear.type = 'peaking'; clear.frequency.value = 3200; clear.gain.value = 3.5;
    even.threshold.value = -26; even.ratio.value = 4; voice.gain.value = .95;
    low.connect(clear).connect(even).connect(voice).connect(master);
    for (const { audio, rate, start } of clips) {
      const peak = audio.reduce((most, value) => Math.max(most, Math.abs(value)), .01);
      const buffer = ctx.createBuffer(1, audio.length, rate), source = ctx.createBufferSource(), level = ctx.createGain();
      buffer.copyToChannel(audio, 0); source.buffer = buffer; level.gain.value = .85 / peak;
      source.connect(level).connect(low); source.start(start);
    }
  }
  if (music) {
    const level = ctx.createGain(), high = clips.length ? .55 : .8, under = .15;
    level.gain.setValueAtTime(high, 0); level.connect(master);
    // Turned down while the voice speaks, back up in the longer gaps.
    const talk = [];
    for (const clip of clips) {
      const until = clip.start + clip.audio.length / clip.rate, last = talk[talk.length - 1];
      if (last && clip.start - last[1] < .7) last[1] = until; else talk.push([clip.start, until]);
    }
    for (const [start, until] of talk) { level.gain.setTargetAtTime(under, Math.max(0, start - .3), .08); level.gain.setTargetAtTime(high, until + .05, .16); }
    await playMusic(ctx, level, drop, total);
  }
  const mixed = await ctx.startRendering();
  const sides = [mixed.getChannelData(0), mixed.getChannelData(1)];
  const peak = Math.max(.01, ...sides.map(side => side.reduce((most, value) => Math.max(most, Math.abs(value)), 0)));
  for (const side of sides) for (let i = 0; i < side.length; i++) side[i] *= .89 / peak;
  return mixed;
}
