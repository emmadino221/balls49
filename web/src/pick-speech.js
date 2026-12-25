// Works out how the presenter's mouth moves from the recorded voice, so it opens on loud sounds,
// rounds on low ones ("oo", "oh") and closes in the gaps. One value for every step of the video.
export const SPEECH_RATE = 30;
export const MOUTHS = ['closed', 'small', 'round', 'wide'];
const HOLD = 2; // steps a mouth shape stays at least, so it never flickers

export function mouthTrack(clips, total) {
  const count = Math.ceil(total * SPEECH_RATE) + 1, level = new Float32Array(count), pitch = new Float32Array(count);
  for (const { audio, rate, start } of clips) {
    const window = Math.round(rate / SPEECH_RATE), loud = [], found = [];
    for (let from = 0; from < audio.length; from += window) {
      let power = 0, crossings = 0;
      const until = Math.min(audio.length, from + window);
      for (let i = from; i < until; i++) { power += audio[i] ** 2; if (i > from && (audio[i] < 0) !== (audio[i - 1] < 0)) crossings++; }
      loud.push(Math.sqrt(power / (until - from))); found.push(crossings * rate / (until - from) / 2);
    }
    const top = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * .92)] || 1, first = Math.round(start * SPEECH_RATE);
    loud.forEach((value, i) => { if (first + i < count) { level[first + i] = Math.min(1, value / top); pitch[first + i] = found[i]; } });
  }
  const mouth = new Uint8Array(count);
  let held = HOLD;
  for (let i = 0; i < count; i++) {
    const now = level[i], wanted = now < .13 ? 0 : now < .42 || pitch[i] > 2600 ? 1 : pitch[i] < 620 ? 2 : 3, last = i ? mouth[i - 1] : 0;
    if (wanted === last || held < HOLD) { mouth[i] = last; held++; } else { mouth[i] = wanted; held = 1; }
  }
  return mouth;
}

// The preview has no voice yet, so the presenter mouths along to each scene instead.
export function previewTrack(scenes, total) {
  const mouth = new Uint8Array(Math.ceil(total * SPEECH_RATE) + 1), pattern = [1, 3, 1, 2, 3, 0, 1, 3, 2, 1, 0, 3, 1];
  for (const { start, length } of scenes) {
    for (let t = .3; t < length - .5; t += 1 / SPEECH_RATE) mouth[Math.round((start + t) * SPEECH_RATE)] = pattern[Math.floor(t * 8) % pattern.length];
  }
  return mouth;
}

export const mouthAt = (track, t) => track?.length ? track[Math.max(0, Math.min(track.length - 1, Math.floor(t * SPEECH_RATE)))] : 0;
