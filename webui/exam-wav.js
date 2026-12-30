// PCM WAV keeps the exported exam portable without adding an encoder.
const RATE = 44100;
const CHANNELS = 2;
const FRAME_BYTES = CHANNELS * 2;
const MAX_BYTES = 0xffffffff - 36;

export async function listeningWav(clips, decode) {
  const parts = [];
  let previous, audio, total = 0;
  for (const clip of clips) {
    if (clip.source !== previous) {
      audio = await decode(clip.source);
      previous = clip.source;
    }
    if (audio.sampleRate !== RATE || audio.numberOfChannels > CHANNELS)
      throw new Error("The recording could not be decoded as mono or stereo at 44.1 kHz.");
    const first = Math.round(clip.start * RATE), last = Math.round(clip.end * RATE);
    if (last > audio.length || last <= first) throw new Error("A clip is empty or ends after its recording.");
    const size = (last - first) * FRAME_BYTES;
    if (total + size > MAX_BYTES) throw new Error("The recording is too long for a WAV file.");

    const left = audio.getChannelData(0), right = audio.numberOfChannels === 2 ? audio.getChannelData(1) : left;
    const pcm = new DataView(new ArrayBuffer(size));
    for (let i = first, at = 0; i < last; i++, at += FRAME_BYTES) {
      pcm.setInt16(at, sample(left[i]), true);
      pcm.setInt16(at + 2, sample(right[i]), true);
    }
    parts.push(pcm.buffer);
    total += size;
  }

  const header = new DataView(new ArrayBuffer(44));
  const id = (offset, text) => [...text].forEach((character, i) => header.setUint8(offset + i, character.charCodeAt(0)));
  id(0, "RIFF");
  header.setUint32(4, 36 + total, true);
  id(8, "WAVE");
  id(12, "fmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, CHANNELS, true);
  header.setUint32(24, RATE, true);
  header.setUint32(28, RATE * FRAME_BYTES, true);
  header.setUint16(32, FRAME_BYTES, true);
  header.setUint16(34, 16, true);
  id(36, "data");
  header.setUint32(40, total, true);
  return new Blob([header.buffer, ...parts], { type: "audio/wav" });
}

function sample(value) {
  const limited = Math.max(-1, Math.min(1, value));
  return Math.round(limited * (limited < 0 ? 32768 : 32767));
}

export const listeningSampleRate = RATE;
