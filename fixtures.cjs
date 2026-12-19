'use strict';

/**
 * Builders of small Ogg files and a shared list of good and bad cases that a consumer can run through its own check, so every place that
 * judges an Ogg file judges the same bytes the same way. The checksum is computed here independently of the rule under test.
 */

const FLAG_CONTINUED = 1;
const FLAG_FIRST = 2;
const FLAG_LAST = 4;
const PAGE_BODY_MAX = 60000;

function crc32Ogg(data) {
  let crc = 0;
  for (const byte of data) {
    crc ^= byte << 24;
    for (let k = 0; k < 8; k++) crc = (crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1) >>> 0;
  }
  return crc >>> 0;
}

/** Lacing values of a packet of `length` bytes that ends on its page. */
const lacingOf = (length) => [...Array(Math.floor(length / 255)).fill(255), length % 255];

/** One page holding the given whole packets, with a correct checksum. */
function oggPage(o) {
  const lacing = o.packets.flatMap((p) => lacingOf(p.length));
  const header = Buffer.alloc(27 + lacing.length);
  header.write('OggS', 0, 'latin1');
  header[5] = o.flags;
  header.writeBigUInt64LE(o.granule, 6);
  header.writeUInt32LE(o.serial === undefined ? 0x1234 : o.serial, 14);
  header.writeUInt32LE(o.sequence, 18);
  header[26] = lacing.length;
  Buffer.from(lacing).copy(header, 27);
  const page = Buffer.concat([header, ...o.packets]);
  page.writeUInt32LE(crc32Ogg(page), 22);
  return page;
}

const HEADER_PAGES = {
  opus: [
    [Buffer.concat([Buffer.from('OpusHead'), Buffer.from([1, 1, 0x38, 0x01]), Buffer.from([0x80, 0xbb, 0, 0, 0, 0, 0])])],
    [Buffer.concat([Buffer.from('OpusTags'), Buffer.alloc(8)])],
  ],
  vorbis: [
    [Buffer.concat([Buffer.from([1]), Buffer.from('vorbis'), Buffer.alloc(23)])],
    [Buffer.concat([Buffer.from([3]), Buffer.from('vorbis'), Buffer.alloc(9)]), Buffer.concat([Buffer.from([5]), Buffer.from('vorbis'), Buffer.alloc(20)])],
  ],
};

/** A valid Ogg file: the codec's header pages, then audio pages of at most `PAGE_BODY_MAX` bytes (`tag` is told in the audio, so another tag is another file). */
function validOgg(o = {}) {
  const { codec = 'opus', tag = 'tone', audioBytes = 400, ended = true } = o;
  const audio = Buffer.alloc(audioBytes);
  Buffer.from(tag).copy(audio);
  const chunks = [];
  for (let from = 0; from < audio.length; from += PAGE_BODY_MAX) chunks.push(audio.subarray(from, from + PAGE_BODY_MAX));
  const pages = [...HEADER_PAGES[codec].map((packets) => ({ packets, granule: 0n })), ...chunks.map((c, i) => ({ packets: [c], granule: BigInt(960 * (i + 1)) }))];
  return Buffer.concat(
    pages.map((p, i) => oggPage({ flags: (i === 0 ? FLAG_FIRST : 0) | (ended && i === pages.length - 1 ? FLAG_LAST : 0), granule: p.granule, sequence: i, packets: p.packets })),
  );
}

/** A valid Ogg file of exactly `size` bytes. */
function validOggOfSize(size, codec = 'opus') {
  let audioBytes = size;
  for (let i = 0; i < 6; i++) {
    const file = validOgg({ codec, audioBytes });
    if (file.length === size) return file;
    audioBytes -= file.length - size;
  }
  throw new Error(`no Ogg file of ${size} bytes`);
}

function flippedChecksum() {
  const file = Buffer.from(validOgg());
  file[file.length - 5] ^= 0xff;
  return file;
}

/** The cases both services judge alike: `holdsAudio` is the answer every consumer's edge must give for `bytes`. */
const CASES = Object.freeze([
  { name: 'opus with audio', holdsAudio: true, bytes: () => validOgg() },
  { name: 'vorbis with audio', holdsAudio: true, bytes: () => validOgg({ codec: 'vorbis' }) },
  { name: 'one byte of audio', holdsAudio: true, bytes: () => validOgg({ audioBytes: 1 }) },
  { name: 'audio over several pages', holdsAudio: true, bytes: () => validOgg({ audioBytes: 130000 }) },
  { name: 'the magic alone', holdsAudio: false, bytes: () => Buffer.from('OggS') },
  { name: 'the magic and one byte', holdsAudio: false, bytes: () => Buffer.from('OggSx') },
  { name: 'opus header pages only', holdsAudio: false, bytes: () => validOgg({ audioBytes: 0 }) },
  { name: 'vorbis header pages only', holdsAudio: false, bytes: () => validOgg({ codec: 'vorbis', audioBytes: 0 }) },
  { name: 'a truncated tail', holdsAudio: false, bytes: () => validOgg().subarray(0, validOgg().length - 10) },
  { name: 'a byte after the last page', holdsAudio: false, bytes: () => Buffer.concat([validOgg(), Buffer.from('x')]) },
  { name: 'a wrong checksum', holdsAudio: false, bytes: flippedChecksum },
  { name: 'no end-of-stream flag', holdsAudio: false, bytes: () => validOgg({ ended: false }) },
  {
    name: 'a codec the rule does not know',
    holdsAudio: false,
    bytes: () => Buffer.concat([
      oggPage({ flags: FLAG_FIRST, granule: 0n, sequence: 0, packets: [Buffer.from('SomeOtherCodecHeader....')] }),
      oggPage({ flags: FLAG_LAST, granule: 960n, sequence: 1, packets: [Buffer.alloc(50)] }),
    ]),
  },
  { name: 'a WAV file', holdsAudio: false, bytes: () => Buffer.from('RIFF\0\0\0\0WAVEfmt ') },
]);

module.exports = { FLAG_CONTINUED, FLAG_FIRST, FLAG_LAST, oggPage, validOgg, validOggOfSize, CASES };
