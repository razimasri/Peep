// Facts read from the head of an audio file: no decoding and no dependency.
// MP3 only for now. Duration is given only when the file states its frame
// count (Xing, Info or VBRI header); otherwise it stays unknown rather than
// estimated from a bitrate that may vary.

const MPEG_RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
const LAYER3_KBPS = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const HEAD_BYTES = 64 * 1024;

function frameAt(bytes, at) {
  if (at + 4 > bytes.length || bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) return null;
  const version = (bytes[at + 1] >> 3) & 3, layer = (bytes[at + 1] >> 1) & 3;
  const bitrateIndex = bytes[at + 2] >> 4, rateIndex = (bytes[at + 2] >> 2) & 3;
  if (version === 1 || layer !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;
  const mpeg1 = version === 3, sampleRate = MPEG_RATES[version][rateIndex];
  const kbps = LAYER3_KBPS[mpeg1 ? 1 : 2][bitrateIndex], samples = mpeg1 ? 1152 : 576;
  const length = Math.floor((samples / 8) * kbps * 1000 / sampleRate) + ((bytes[at + 2] >> 1) & 1);
  return { version, mpeg1, sampleRate, kbps, samples, length, mono: bytes[at + 3] >> 6 === 3 };
}

const tag = (bytes, at) => String.fromCharCode(...bytes.subarray(at, at + 4));
const u32 = (bytes, at) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;

// bytes: the whole file or at least its head. Returns null unless two
// consecutive MPEG Layer III frames agree.
export function probeMp3(bytes) {
  let start = 0;
  // ID3v2: "ID3", version, flags, then a syncsafe size; a footer adds 10 bytes.
  if (tag(bytes, 0).startsWith("ID3") && bytes.length >= 10) {
    start = 10 + ((bytes[6] & 0x7f) << 21 | (bytes[7] & 0x7f) << 14 | (bytes[8] & 0x7f) << 7 | (bytes[9] & 0x7f));
    if (bytes[5] & 0x10) start += 10;
  }
  const end = Math.min(bytes.length, start + HEAD_BYTES);
  for (let at = start; at < end; at++) {
    const frame = frameAt(bytes, at);
    if (!frame) continue;
    const next = frameAt(bytes, at + frame.length);
    if (!next || next.version !== frame.version || next.sampleRate !== frame.sampleRate) continue;
    const result = {
      container: "mp3", codec: "mp3", sample_rate: frame.sampleRate, channels: frame.mono ? 1 : 2,
      duration_ms: null, evidence: { first_frame: at, header: null },
    };
    const side = frame.mpeg1 ? (frame.mono ? 17 : 32) : (frame.mono ? 9 : 17);
    const xing = at + 4 + side;
    let frames = null;
    if (["Xing", "Info"].includes(tag(bytes, xing)) && u32(bytes, xing + 4) & 1) {
      frames = u32(bytes, xing + 8);
      result.evidence.header = tag(bytes, xing);
    } else if (tag(bytes, at + 36) === "VBRI") {
      frames = u32(bytes, at + 36 + 14);
      result.evidence.header = "VBRI";
    }
    if (frames) result.duration_ms = Math.round((frames * frame.samples * 1000) / frame.sampleRate);
    return result;
  }
  return null;
}
