# ogg-audio

Checks that a file is an Ogg stream that really holds audio, not just something with an `.ogg` name or an `OggS` at the start. Useful at the edge of a service that accepts audio uploads, so one rule decides for every place that takes the file.

No dependencies. Node 20 or newer. Opus and Vorbis are recognised.

## Install

```sh
npm install github:krtuworks/ogg-audio
```

```js
const fs = require('node:fs');
const { holdsOggAudio, CODECS } = require('@krtuworks/ogg-audio');

holdsOggAudio(fs.readFileSync('tone.ogg'));   // true or false
CODECS;                                       // ['opus', 'vorbis']
```

Or copy `index.cjs` into your project. Type definitions are in `index.d.cts`.

`holdsOggAudio(bytes)` takes a `Buffer` and returns a boolean. Anything that is not a `Buffer` returns `false`.

## What is checked

A file passes only if all of these hold:

- Every page is complete and intact: the `OggS` capture pattern, a correct page checksum, pages in sequence from zero, one logical stream.
- The first page is flagged as the start of the stream, and no page after it is.
- The first packet lies whole on the first page and identifies a known codec (`OpusHead` or the Vorbis identification header).
- The stream ends on a page boundary, with the end-of-stream flag set and no packet left half finished.
- At least one page carries audio after the codec's header packets.

## What is not checked

The audio itself is not decoded. A file can pass and still contain noise or silence. Duration, sample rate and channel count are not inspected either. If you need those, decode the file with a real decoder after this check has let it through.

## Adding a codec

`CODECS` in `index.cjs` has one line per codec: its name, how its identification header is recognised, and how many header packets it has. A new codec is one more line.

## Test helpers

`fixtures.cjs` builds small Ogg files (`validOgg`, `validOggOfSize`, `oggPage`) and exports `CASES`, a list of good and bad files with the expected verdict. If several parts of your system judge Ogg files, run `CASES` through each of them and they will agree. The checksum is computed in the fixtures independently of the rule under test.

## Tests

```sh
npm test
```

## License

MIT. See [LICENSE](LICENSE).
