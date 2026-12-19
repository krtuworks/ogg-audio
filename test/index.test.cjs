'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { holdsOggAudio, CODECS } = require('../index.cjs');
const { CASES, validOgg, validOggOfSize } = require('../fixtures.cjs');

test('every shared case is judged as it says, accepted and refused ones both present', () => {
  assert.ok(CASES.some((c) => c.holdsAudio) && CASES.some((c) => !c.holdsAudio));
  for (const c of CASES) assert.equal(holdsOggAudio(c.bytes()), c.holdsAudio, c.name);
});

test('every codec the rule knows has an accepted file; something that is not bytes is refused', () => {
  assert.deepEqual([...CODECS].sort(), ['opus', 'vorbis']);
  for (const codec of CODECS) assert.ok(holdsOggAudio(validOgg({ codec })), codec);
  assert.equal(holdsOggAudio('OggS'), false);
});

test('a file of an exact size is built at that size', () => {
  assert.equal(validOggOfSize(4096).length, 4096);
  assert.ok(holdsOggAudio(validOggOfSize(4096)));
});
