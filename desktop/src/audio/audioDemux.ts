/**
 * Splits a whole audio file into the packets a WebCodecs AudioDecoder takes, with the
 * start time of each, so streamPlayback.ts can decode any stretch of it on demand.
 *
 * Handles what the local library and downloads actually hold: MP3, and Opus in Ogg
 * (.opus) or WebM (downloads). Anything else - or a file these parsers don't understand -
 * returns null and plays through the <audio> element instead.
 *
 * Packet times come from the codec, not the container: every MP3 frame holds a fixed
 * number of samples, and every Opus packet says its own length in its first byte.
 */

export interface DemuxedAudio {
  codec: 'mp3' | 'opus';
  sampleRate: number;
  channels: number;
  /** Opus: the OpusHead header, which the decoder needs as its description. */
  description?: Uint8Array;
  /** Packets are `bytes.subarray(offsets[i], offsets[i] + sizes[i])`. */
  bytes: Uint8Array;
  offsets: Uint32Array;
  sizes: Uint32Array;
  /** Start of each packet, in seconds. */
  starts: Float64Array;
  count: number;
  /** Seconds. */
  duration: number;
}

export const demuxAudio = (data: ArrayBuffer, ext: string): DemuxedAudio | null => {
  const bytes = new Uint8Array(data);
  try {
    if (ext === 'mp3') return demuxMp3(bytes);
    if (ext === 'opus' || ext === 'ogg') return demuxOgg(bytes);
    if (ext === 'webm' || ext === 'mka') return demuxWebm(bytes).media;
  } catch {
    // Truncated or unusual file: let the element have a go.
  }
  return null;
};

/** Index of the packet playing at `seconds`. */
export const packetAt = (media: DemuxedAudio, seconds: number): number => {
  let lo = 0;
  let hi = media.count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (media.starts[mid] <= seconds) lo = mid;
    else hi = mid - 1;
  }
  return lo;
};

/** Growable packet table. */
class Packets {
  offsets = new Uint32Array(4096);
  sizes = new Uint32Array(4096);
  starts = new Float64Array(4096);
  count = 0;
  time = 0;

  push(offset: number, size: number, seconds: number) {
    if (this.count === this.offsets.length) {
      const grow = <T extends Uint32Array | Float64Array>(a: T): T => {
        const b = new (a.constructor as { new (n: number): T })(a.length * 2);
        b.set(a);
        return b;
      };
      this.offsets = grow(this.offsets);
      this.sizes = grow(this.sizes);
      this.starts = grow(this.starts);
    }
    this.offsets[this.count] = offset;
    this.sizes[this.count] = size;
    this.starts[this.count] = this.time;
    this.count++;
    this.time += seconds;
  }

  result(base: Omit<DemuxedAudio, 'offsets' | 'sizes' | 'starts' | 'count' | 'duration'>): DemuxedAudio | null {
    if (this.count === 0) return null;
    return {
      ...base,
      offsets: this.offsets.subarray(0, this.count),
      sizes: this.sizes.subarray(0, this.count),
      starts: this.starts.subarray(0, this.count),
      count: this.count,
      duration: this.time,
    };
  }
}

// ---------- MP3 ----------

const MP3_BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MP3_BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const MP3_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000], // MPEG 1
  2: [22050, 24000, 16000], // MPEG 2
  0: [11025, 12000, 8000], // MPEG 2.5
};

interface Mp3Frame {
  length: number;
  samples: number;
  sampleRate: number;
  channels: number;
}

/** A Layer III frame header at `i`, or null. Free-format bitrates are not supported. */
const mp3Frame = (b: Uint8Array, i: number): Mp3Frame | null => {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
  const version = (b[i + 1] >> 3) & 3;
  const layer = (b[i + 1] >> 1) & 3;
  const bitrateIndex = b[i + 2] >> 4;
  const rateIndex = (b[i + 2] >> 2) & 3;
  if (version === 1 || layer !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;
  const v1 = version === 3;
  const bitrate = (v1 ? MP3_BITRATES_V1 : MP3_BITRATES_V2)[bitrateIndex] * 1000;
  const sampleRate = MP3_RATES[version][rateIndex];
  const padding = (b[i + 2] >> 1) & 1;
  const length = Math.floor(((v1 ? 144 : 72) * bitrate) / sampleRate) + padding;
  return { length, samples: v1 ? 1152 : 576, sampleRate, channels: b[i + 3] >> 6 === 3 ? 1 : 2 };
};

const demuxMp3 = (b: Uint8Array): DemuxedAudio | null => {
  let i = 0;
  // ID3v2 tags, possibly several.
  while (i + 10 <= b.length && b[i] === 0x49 && b[i + 1] === 0x44 && b[i + 2] === 0x33) {
    const size = ((b[i + 6] & 0x7f) << 21) | ((b[i + 7] & 0x7f) << 14) | ((b[i + 8] & 0x7f) << 7) | (b[i + 9] & 0x7f);
    i += 10 + size + (b[i + 5] & 0x10 ? 10 : 0);
  }
  const packets = new Packets();
  let first: Mp3Frame | null = null;
  while (i + 4 <= b.length) {
    const f = mp3Frame(b, i);
    // Resync on junk; when syncing, also demand a valid frame right after, so a stray
    // 0xFFE in the data isn't taken for a header.
    const trusted =
      f &&
      (packets.count > 0 || i + f.length >= b.length || mp3Frame(b, i + f.length)) &&
      (!first || f.sampleRate === first.sampleRate);
    if (!f || !trusted) {
      if (b[i] === 0x54 && b[i + 1] === 0x41 && b[i + 2] === 0x47) break; // ID3v1 at the end
      i++;
      continue;
    }
    if (i + f.length > b.length) break;
    first ??= f;
    packets.push(i, f.length, f.samples / f.sampleRate);
    i += f.length;
  }
  if (!first) return null;
  return packets.result({ codec: 'mp3', sampleRate: first.sampleRate, channels: first.channels, bytes: b });
};

// ---------- Opus ----------

/** Length of an Opus packet in seconds, from its TOC byte (RFC 6716 §3.1). */
export const opusPacketSamples = (p: Uint8Array): number => {
  if (p.length === 0) return 0;
  const config = p[0] >> 3;
  const frameMs =
    config < 12 ? [10, 20, 40, 60][config & 3] : config < 16 ? [10, 20][config & 1] : [2.5, 5, 10, 20][config & 3];
  const code = p[0] & 3;
  const frames = code === 0 ? 1 : code === 3 ? (p.length > 1 ? p[1] & 0x3f : 0) : 2;
  return frames * frameMs * 48; // 48 samples per ms at 48 kHz
};

export const opusPacketSeconds = (p: Uint8Array): number => {
  return opusPacketSamples(p) / 48000;
};

const opusHeadInfo = (head: Uint8Array): { channels: number } | null => {
  const magic = String.fromCharCode(...head.subarray(0, 8));
  if (magic !== 'OpusHead' || head.length < 19) return null;
  return { channels: head[9] };
};

const demuxOgg = (b: Uint8Array): DemuxedAudio | null => {
  // Packets can continue across pages, so they're copied out into one contiguous buffer.
  const out = new Uint8Array(b.length);
  let outLen = 0;
  const packets = new Packets();
  let head: Uint8Array | null = null;
  let serial = -1;
  let headersSeen = 0;
  let pending: number[] = []; // [offset, size] pieces of a packet that continues on the next page

  let i = 0;
  while (i + 27 <= b.length) {
    if (b[i] !== 0x4f || b[i + 1] !== 0x67 || b[i + 2] !== 0x67 || b[i + 3] !== 0x53) return null; // "OggS"
    const pageSerial = b[i + 14] | (b[i + 15] << 8) | (b[i + 16] << 16) | (b[i + 17] << 24);
    const segments = b[i + 26];
    let body = i + 27 + segments;
    if (body > b.length) break;
    if (serial === -1) serial = pageSerial;
    const mine = pageSerial === serial;
    for (let s = 0; s < segments; s++) {
      const len = b[i + 27 + s];
      if (mine) pending.push(body, len);
      body += len;
      if (len < 255 && mine) {
        let size = 0;
        for (let k = 1; k < pending.length; k += 2) size += pending[k];
        const packet = new Uint8Array(size);
        let at = 0;
        for (let k = 0; k < pending.length; k += 2) {
          packet.set(b.subarray(pending[k], pending[k] + pending[k + 1]), at);
          at += pending[k + 1];
        }
        pending = [];
        if (headersSeen === 0) {
          if (!opusHeadInfo(packet)) return null;
          head = packet;
          headersSeen++;
        } else if (headersSeen === 1) {
          headersSeen++; // OpusTags
        } else if (size > 0) {
          out.set(packet, outLen);
          packets.push(outLen, size, opusPacketSeconds(packet));
          outLen += size;
        }
      }
    }
    i = body;
  }
  if (!head) return null;
  return packets.result({
    codec: 'opus',
    sampleRate: 48000,
    channels: opusHeadInfo(head)!.channels,
    description: head,
    bytes: out.subarray(0, outLen),
  });
};

// ---------- WebM (Matroska) ----------

const EBML_SEGMENT = 0x18538067;
const EBML_CLUSTER = 0x1f43b675;
const EBML_TRACKS = 0x1654ae6b;
const EBML_TRACK_ENTRY = 0xae;
const EBML_TRACK_NUMBER = 0xd7;
const EBML_CODEC_ID = 0x86;
const EBML_CODEC_PRIVATE = 0x63a2;
const EBML_SIMPLE_BLOCK = 0xa3;
const EBML_BLOCK_GROUP = 0xa0;
const EBML_BLOCK = 0xa1;
const EBML_INFO = 0x1549a966;
const EBML_TIMECODE_SCALE = 0x2ad7b1;
const EBML_DURATION = 0x4489;
const EBML_CLUSTER_TIMECODE = 0xe7;
const EBML_CUES = 0x1c53bb6b;
const EBML_CUE_POINT = 0xbb;
const EBML_CUE_TIME = 0xb3;
const EBML_CUE_TRACK_POSITIONS = 0xb7;
const EBML_CUE_CLUSTER_POSITION = 0xf1;

/** Reads an EBML variable-length integer; `id` keeps the length marker bits. */
const vint = (b: Uint8Array, i: number, id: boolean): { value: number; length: number; unknown: boolean } => {
  const first = b[i];
  let length = 1;
  while (length <= 8 && !(first & (0x80 >> (length - 1)))) length++;
  if (length > 8) throw new Error('Bad EBML');
  let value = id ? first : first & (0xff >> length);
  let allOnes = value === 0xff >> length;
  for (let k = 1; k < length; k++) {
    value = value * 256 + b[i + k];
    if (b[i + k] !== 0xff) allOnes = false;
  }
  return { value, length, unknown: !id && allOnes };
};

/**
 * `partial`: `b` is the start of a file still downloading. Elements that don't fit in it yet are
 * left out instead of read short, so every packet returned is whole, and the same bytes always
 * give the same packets (a longer prefix only adds packets at the end).
 *
 * `from`: the byte offset of a Cluster to start at instead of the first one, for a stretch of a file
 * fetched on its own (a seek into a part not downloaded yet). The header still comes from the start
 * of `b`; the bytes in between are never looked at. Packet times then come from the clusters'
 * timecodes, since the packets before them aren't there to add up.
 */
export const demuxWebm = (b: Uint8Array, partial = false, from = 0): WebmResult => {
  const packets = new Packets();
  let head: Uint8Array | null = null;
  let opusTrack = -1;
  let timecodeScale = 1_000_000;
  let declaredDuration: number | null = null;
  // Partial: stops walking at the first element that isn't all there yet.
  let truncated = false;

  // Walks one level of elements in [start, end), descending only into the containers
  // that lead to tracks and blocks.
  const walk = (start: number, end: number) => {
    let i = start;
    while (i < end && !truncated) {
      if (partial && i + 12 > b.length && !fitsHeader(b, i)) {
        truncated = true;
        return;
      }
      // Before `from`: skip to it at the first Cluster, or at a hole (no element id starts with 0).
      if (i < from && b[i] === 0) {
        i = from;
        continue;
      }
      const id = vint(b, i, true);
      if (id.value === EBML_CLUSTER && i < from) {
        i = from;
        continue;
      }
      const size = vint(b, i + id.length, false);
      const data = i + id.length + size.length;
      const declaredEnd = size.unknown ? end : data + size.value;
      const container =
        id.value === EBML_SEGMENT ||
        id.value === EBML_CLUSTER ||
        id.value === EBML_TRACKS ||
        id.value === EBML_BLOCK_GROUP;
      if (partial && declaredEnd > b.length) {
        // A container is read as far as it goes; anything else waits for the rest of its bytes.
        if (container && data <= b.length) walk(data, b.length);
        truncated = true;
        return;
      }
      const stop = size.unknown ? end : Math.min(end, declaredEnd);
      switch (id.value) {
        case EBML_SEGMENT:
        case EBML_CLUSTER:
        case EBML_TRACKS:
        case EBML_BLOCK_GROUP:
          walk(data, stop);
          break;
        case EBML_TRACK_ENTRY:
          readTrack(data, stop);
          break;
        case EBML_INFO:
          readInfo(data, stop);
          break;
        case EBML_SIMPLE_BLOCK:
        case EBML_BLOCK:
          readBlock(data, stop);
          break;
        case EBML_CLUSTER_TIMECODE:
          if (from > 0) packets.time = (readUint(data, size.value) * timecodeScale) / 1e9;
          break;
      }
      i = stop;
    }
  };

  const readTrack = (start: number, end: number) => {
    let number = -1;
    let codec = '';
    let priv: Uint8Array | null = null;
    let i = start;
    while (i < end) {
      const id = vint(b, i, true);
      const size = vint(b, i + id.length, false);
      const data = i + id.length + size.length;
      if (id.value === EBML_TRACK_NUMBER) number = readUint(data, size.value);
      else if (id.value === EBML_CODEC_ID) codec = String.fromCharCode(...b.subarray(data, data + size.value));
      else if (id.value === EBML_CODEC_PRIVATE) priv = b.slice(data, data + size.value);
      i = data + size.value;
    }
    if (codec === 'A_OPUS' && priv && opusHeadInfo(priv) && opusTrack === -1) {
      opusTrack = number;
      head = priv;
    }
  };

  const readInfo = (start: number, end: number) => {
    let i = start;
    let raw: number | null = null;
    while (i < end) {
      const id = vint(b, i, true);
      const size = vint(b, i + id.length, false);
      const data = i + id.length + size.length;
      if (id.value === EBML_TIMECODE_SCALE) timecodeScale = readUint(data, size.value);
      else if (id.value === EBML_DURATION && (size.value === 4 || size.value === 8)) {
        const view = new DataView(b.buffer, b.byteOffset + data, size.value);
        raw = size.value === 4 ? view.getFloat32(0) : view.getFloat64(0);
      }
      i = data + size.value;
    }
    if (raw !== null && raw > 0) declaredDuration = (raw * timecodeScale) / 1e9;
  };

  const readUint = (at: number, n: number) => {
    let v = 0;
    for (let k = 0; k < n; k++) v = v * 256 + b[at + k];
    return v;
  };

  const readBlock = (start: number, end: number) => {
    const track = vint(b, start, false);
    if (track.value !== opusTrack) return;
    const flags = b[start + track.length + 2];
    // Laced blocks (several frames in one) aren't worth supporting: YouTube doesn't use them.
    if (flags & 0x06) throw new Error('Laced WebM blocks');
    const at = start + track.length + 3;
    const packet = b.subarray(at, end);
    packets.push(at, end - at, opusPacketSeconds(packet));
  };

  walk(0, b.length);
  const media = head
    ? packets.result({
        codec: 'opus',
        sampleRate: 48000,
        channels: opusHeadInfo(head)!.channels,
        description: head,
        bytes: b,
      })
    : null;
  return { media, declaredDuration };
};

interface WebmResult {
  media: DemuxedAudio | null;
  /** Seconds, from the file's header: the whole song's length while only part of it is here. */
  declaredDuration: number | null;
}

/** Whether a whole element id and size can be read at `i` (they are at most 12 bytes). */
const fitsHeader = (b: Uint8Array, i: number): boolean => {
  const idLength = Math.clz32(b[i] ?? 0) - 23;
  if (i >= b.length || idLength < 1 || idLength > 4 || i + idLength >= b.length) return false;
  const sizeLength = Math.clz32(b[i + idLength]) - 23;
  return sizeLength >= 1 && sizeLength <= 8 && i + idLength + sizeLength <= b.length;
};

/**
 * The packets in the first part of a WebM (Opus) file that is still downloading, and the whole
 * song's length from its header. Null media until the header and a first packet are in.
 */
export const demuxWebmPrefix = (data: Uint8Array): WebmResult => {
  try {
    return demuxWebm(data, true);
  } catch {
    return { media: null, declaredDuration: null };
  }
};

/**
 * The packets in [from, b.length) of a WebM file only partly here: `from` is 0 (the first part of
 * the download) or a Cluster's offset (a stretch fetched for a seek), and the header must be in `b`.
 * The media holds a copy of just those bytes, since the playback hands its bytes to the decoder.
 */
export const demuxWebmSpan = (b: Uint8Array, from: number): WebmResult => {
  try {
    const { media, declaredDuration } = demuxWebm(b, true, from);
    if (!media) return { media: null, declaredDuration };
    for (let k = 0; k < media.count; k++) media.offsets[k] -= from;
    return { media: { ...media, bytes: b.slice(from) }, declaredDuration };
  } catch {
    return { media: null, declaredDuration: null };
  }
};

/** A seek point from a WebM file's index: a Cluster's byte offset in the file and the time it starts at. */
export interface WebmCue {
  seconds: number;
  offset: number;
}

/**
 * The seek index (Cues) from the head of a WebM file, oldest first: where in the file each ~10 s
 * starts. Empty when the index isn't before the first Cluster (YouTube's always is) or isn't all here.
 */
export const webmCues = (b: Uint8Array): WebmCue[] => {
  try {
    const element = (i: number) => {
      const id = vint(b, i, true);
      const size = vint(b, i + id.length, false);
      const data = i + id.length + size.length;
      return { id: id.value, data, end: data + size.value, unknown: size.unknown };
    };
    const uint = (at: number, end: number) => {
      let v = 0;
      for (let k = at; k < end; k++) v = v * 256 + b[k];
      return v;
    };
    let i = 0;
    let segment = -1;
    while (i + 12 <= b.length && segment < 0) {
      const e = element(i);
      if (e.id === EBML_SEGMENT) segment = e.data;
      else i = e.end;
    }
    if (segment < 0) return [];
    let timecodeScale = 1_000_000;
    let raw: { time: number; position: number }[] = [];
    for (i = segment; i + 12 <= b.length;) {
      const e = element(i);
      if (e.id === EBML_CLUSTER || e.unknown || e.end > b.length) break;
      if (e.id === EBML_INFO) {
        for (let j = e.data; j < e.end;) {
          const f = element(j);
          if (f.id === EBML_TIMECODE_SCALE) timecodeScale = uint(f.data, f.end);
          j = f.end;
        }
      } else if (e.id === EBML_CUES) {
        raw = [];
        for (let j = e.data; j < e.end;) {
          const point = element(j);
          if (point.id === EBML_CUE_POINT) {
            let time = -1;
            let position = -1;
            for (let k = point.data; k < point.end;) {
              const f = element(k);
              if (f.id === EBML_CUE_TIME) time = uint(f.data, f.end);
              else if (f.id === EBML_CUE_TRACK_POSITIONS && position < 0) {
                for (let m = f.data; m < f.end;) {
                  const g = element(m);
                  if (g.id === EBML_CUE_CLUSTER_POSITION) position = uint(g.data, g.end);
                  m = g.end;
                }
              }
              k = f.end;
            }
            if (time >= 0 && position >= 0) raw.push({ time, position });
          }
          j = point.end;
        }
      }
      i = e.end;
    }
    return raw
      .map(({ time, position }) => ({ seconds: (time * timecodeScale) / 1e9, offset: segment + position }))
      .sort((a, c) => a.offset - c.offset);
  } catch {
    return [];
  }
};
