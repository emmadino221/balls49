// Reads the pick videos' lines aloud with Piper voices, which run in the browser. It works off the
// page's own thread so the page stays usable. A voice (about 60 MB) is downloaded the first time it
// is used and kept by the browser. The voices were made from public domain recordings.
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { phonemize } from 'phonemizer';

const VOICES = 'https://huggingface.co/rhasspy/piper-voices/resolve/97f2183611472245675bc257b5849a85ad0e853e/en/en_US';
const PACE = 1.12, STEADY = .6; // a little slower and steadier than the voice's own setting, so team names are clear
const loaded = new Map();
ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href };
ort.env.wasm.numThreads = 1;

async function download(url, onProgress) {
  const cache = await caches.open('pick-video-voices');
  const saved = await cache.match(url);
  if (saved) return saved.arrayBuffer();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The voice could not be downloaded (${response.status}).`);
  const total = Number(response.headers.get('content-length')) || 0, reader = response.body.getReader(), parts = [];
  for (let size = 0; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); size += value.length;
    if (total) onProgress(size / total);
  }
  const blob = new Blob(parts);
  await cache.put(url, new Response(blob)).catch(() => {}); // a full disk only means downloading again next time
  return blob.arrayBuffer();
}

async function loadVoice(name) {
  const url = `${VOICES}/${name}/medium/en_US-${name}-medium.onnx`;
  const config = JSON.parse(new TextDecoder().decode(await download(`${url}.json`, () => {})));
  const model = await download(url, part => self.postMessage({ loading: part }));
  return { config, session: await ort.InferenceSession.create(model, { executionProviders: ['wasm'] }) };
}

// The voice is given sounds, not letters; punctuation is kept because it makes the pauses.
async function soundIds(line, config) {
  const ids = [...config.phoneme_id_map['^'], ...config.phoneme_id_map._];
  for (const part of line.match(/[^.,:!?]+[.,:!?]*/g) || []) {
    const [, words, mark] = /^(.*?)([.,:!?]*)$/s.exec(part);
    const sounds = (await phonemize(words.trim(), config.espeak.voice)).join(' ');
    for (const sound of `${sounds}${mark.slice(0, 1)} `.normalize('NFD')) {
      if (config.phoneme_id_map[sound]) ids.push(...config.phoneme_id_map[sound], ...config.phoneme_id_map._);
    }
  }
  return [...ids, ...config.phoneme_id_map.$];
}

async function speak(line, { config, session }) {
  const ids = await soundIds(line, config), { noise_scale: noise, length_scale: length, noise_w: width } = config.inference;
  const feeds = { input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([noise * STEADY, length * PACE, width * STEADY]), [3]) };
  if (session.inputNames.includes('sid')) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
  return (await session.run(feeds))[session.outputNames[0]].data.slice();
}

self.onmessage = async ({ data: { lines, voice } }) => {
  try {
    if (!loaded.has(voice)) loaded.set(voice, await loadVoice(voice));
    const speaker = loaded.get(voice);
    for (let index = 0; index < lines.length; index++) {
      const audio = await speak(lines[index], speaker);
      self.postMessage({ index, audio, rate: speaker.config.audio.sample_rate }, [audio.buffer]);
    }
    self.postMessage({ done: true });
  } catch (error) {
    self.postMessage({ error: String(error?.message || error) });
  }
};
