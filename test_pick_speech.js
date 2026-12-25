'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = () => import('./web/src/pick-speech.js');
const rate = 22050;
// A tone of the given length and pitch; loudness 0 is silence.
const tone = (seconds, hertz, loudness) => Float32Array.from({ length: seconds * rate }, (_, i) => loudness * Math.sin(2 * Math.PI * hertz * i / rate));
const join = (...parts) => Float32Array.from(parts.flatMap(part => [...part]));

test('the mouth opens with the voice and closes in the silence', async () => {
    const { mouthTrack, mouthAt, MOUTHS } = await load();
    const audio = join(tone(.5, 1000, .5), tone(.5, 1000, 0), tone(.5, 300, .5), tone(.5, 1000, .15));
    const track = mouthTrack([{ audio, rate, start: 1 }], 4), shape = t => MOUTHS[mouthAt(track, t)];
    assert.equal(shape(.5), 'closed', 'before the line starts');
    assert.equal(shape(1.25), 'wide');
    assert.equal(shape(1.75), 'closed');
    assert.equal(shape(2.25), 'round', 'low sounds round the lips');
    assert.equal(shape(2.75), 'small', 'quiet sounds barely open it');
    assert.equal(shape(3.5), 'closed', 'after the line');
});
test('a mouth shape never flickers for a single step', async () => {
    const { mouthTrack } = await load();
    const audio = join(...Array.from({ length: 40 }, (_, i) => tone(1 / 30, 1000, i % 2 ? .5 : 0)));
    const track = [...mouthTrack([{ audio, rate, start: 0 }], 1.3)];
    const runs = track.join('').match(/(.)\1*/g).slice(1, -1);
    assert.ok(runs.every(run => run.length >= 2), runs.join(' '));
});
test('a video without a voice keeps the mouth closed, and any time is safe to ask for', async () => {
    const { mouthTrack, mouthAt, previewTrack } = await load();
    assert.ok(mouthTrack([], 5).every(value => value === 0));
    assert.equal(mouthAt(null, 1), 0);
    assert.equal(mouthAt(mouthTrack([], 5), 99), 0);
    assert.equal(mouthAt(mouthTrack([], 5), -1), 0);
    assert.ok(previewTrack([{ start: 0, length: 4 }], 4).some(value => value === 3));
});
