'use strict';

/**
 * ogg-audio: whether a file is an Ogg stream that really holds audio. Every service that takes an audio file can check it with this one
 * rule at its own edge, so a file that is valid for one is valid for all.
 * Well-formed pages (capture pattern, checksum, order, one stream), a known codec's identification header, an end on a page boundary with the
 * end-of-stream flag, and at least one audio page after the header packets.
 */

const startsWith = (packet, text, at = 0) => packet.subarray(at, at + text.length).toString('latin1') === text;

/** One line per codec: adding a codec is one line here. */
const CODECS = Object.freeze([
  { name: 'opus', recognises: (p) => p.length >= 19 && startsWith(p, 'OpusHead'), headerPackets: 2 },
  { name: 'vorbis', recognises: (p) => p.length >= 30 && p[0] === 1 && startsWith(p, 'vorbis', 1), headerPackets: 3 },
]);

const PAGE_HEADER_BYTES = 27;
const FLAG_CONTINUED = 1;
const FLAG_FIRST = 2;
const FLAG_LAST = 4;
const KNOWN_FLAGS = FLAG_CONTINUED | FLAG_FIRST | FLAG_LAST;
const NO_PACKET_ENDS = 0xffffffffffffffffn;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = (i << 24) >>> 0;
    for (let k = 0; k < 8; k++) r = (r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1) >>> 0;
    table[i] = r;
  }
  return table;
})();

/** The Ogg page checksum: the page with its checksum field read as zero. */
function pageCrc(page) {
  let crc = 0;
  for (let i = 0; i < page.length; i++) {
    const byte = i >= 22 && i < 26 ? 0 : page[i];
    crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ byte) & 0xff]) >>> 0;
  }
  return crc;
}

/** The page that starts at `at`, or null when it is not a complete, intact page. Pieces: the bytes of each packet on the page, and whether it ends here. */
function readPage(bytes, at) {
  if (bytes.length - at < PAGE_HEADER_BYTES || !startsWith(bytes.subarray(at, at + 4), 'OggS') || bytes[at + 4] !== 0) return null;
  const segments = bytes[at + 26];
  const bodyStart = at + PAGE_HEADER_BYTES + segments;
  if (segments === 0 || bodyStart > bytes.length) return null;
  const lacing = bytes.subarray(at + PAGE_HEADER_BYTES, bodyStart);
  const end = bodyStart + lacing.reduce((sum, v) => sum + v, 0);
  if (end > bytes.length) return null;
  const page = bytes.subarray(at, end);
  if (pageCrc(page) !== page.readUInt32LE(22)) return null;
  const pieces = [];
  let from = bodyStart;
  let carried = 0;
  for (const v of lacing) {
    carried += v;
    if (v < 255) {
      pieces.push({ bytes: bytes.subarray(from, from + carried), ends: true });
      from += carried;
      carried = 0;
    }
  }
  if (carried > 0) pieces.push({ bytes: bytes.subarray(from, from + carried), ends: false });
  return { end, flags: bytes[at + 5], granule: bytes.readBigUInt64LE(at + 6), serial: bytes.readUInt32LE(at + 14), sequence: bytes.readUInt32LE(at + 18), pieces };
}

/** The codec named by the first packet of the stream, which must lie whole on the first page. */
function codecOf(first) {
  const packet = first.pieces[0];
  return packet && packet.ends ? (CODECS.find((c) => c.recognises(packet.bytes)) || null) : null;
}

function holdsOggAudio(bytes) {
  if (!Buffer.isBuffer(bytes)) return false;
  let at = 0;
  let sequence = 0;
  let serial = 0;
  let codec = null;
  let packetsEnded = 0;
  let midPacket = false;
  let audioPages = 0;
  let last = false;
  while (at < bytes.length) {
    const page = readPage(bytes, at);
    if (!page || last || (page.flags & ~KNOWN_FLAGS) !== 0 || page.sequence !== sequence) return false;
    const isFirst = sequence === 0;
    if (Boolean(page.flags & FLAG_FIRST) !== isFirst || Boolean(page.flags & FLAG_CONTINUED) !== midPacket) return false;
    if (isFirst) {
      serial = page.serial;
      codec = codecOf(page);
      if (!codec) return false;
    } else if (page.serial !== serial) return false;
    if (codec && packetsEnded >= codec.headerPackets && page.granule > 0n && page.granule !== NO_PACKET_ENDS) audioPages++;
    packetsEnded += page.pieces.filter((p) => p.ends).length;
    midPacket = !page.pieces[page.pieces.length - 1].ends;
    last = Boolean(page.flags & FLAG_LAST);
    sequence++;
    at = page.end;
  }
  return last && !midPacket && audioPages > 0;
}

module.exports = { holdsOggAudio, CODECS: CODECS.map((c) => c.name) };
