// A picture-to-LaTeX reader for printed formulas: Pix2Text MFR 1.5 (MIT code
// and weights; a DeiT encoder and a TrOCR decoder as ONNX files) run on ONNX
// Runtime Web. The host supplies the runtime module and the model's files, so
// the same code runs in a browser worker and under Node; nothing here touches
// the DOM, a file system or the network. The reading is a second opinion for
// second-opinion.js to compare; it is never stored as extracted content.
export const FORMULA_MODEL = "pix2text-mfr-1.5";
export const MODEL_FILES = ["encoder_model.onnx", "decoder_model.onnx", "tokenizer.json"];
const SIDE = 384, START = 1, END = 2;

// --- ONNX files as protobuf: just enough to cut a graph in two ---
function varint(bytes, at) {
  let value = 0, scale = 1;
  for (;;) {
    const byte = bytes[at++];
    value += (byte & 127) * scale;
    if (byte < 128) return [value, at];
    scale *= 128;
  }
}
// The fields of one message: [number, wire type, start, value start, end].
function* fields(bytes, from = 0, to = bytes.length) {
  for (let at = from; at < to;) {
    const start = at;
    let key, length;
    [key, at] = varint(bytes, at);
    const wire = key % 8;
    let value = at;
    if (wire === 0) [, at] = varint(bytes, at);
    else if (wire === 1) at += 8;
    else if (wire === 5) at += 4;
    else if (wire === 2) {
      [length, at] = varint(bytes, at);
      value = at;
      at += length;
    } else throw new Error("Unsupported ONNX field.");
    yield [Math.floor(key / 8), wire, start, value, at];
  }
}
const decoder = new TextDecoder(), encoder = new TextEncoder();
function strings(bytes, from, to, wanted) {
  const found = [];
  for (const [field, , , value, end] of fields(bytes, from, to))
    if (field === wanted) found.push(decoder.decode(bytes.subarray(value, end)));
  return found;
}
function writeVarint(value) {
  const out = [];
  for (; value >= 128; value = Math.floor(value / 128)) out.push((value % 128) | 128);
  out.push(value);
  return out;
}
const message = (field, parts) => {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  return [Uint8Array.from([...writeVarint(field * 8 + 2), ...writeVarint(length)]), ...parts];
};
function join(parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
// A float tensor value of any shape, as a graph input or output.
const floatValue = (field, name) => message(field, [...message(1, [encoder.encode(name)]), Uint8Array.from([0x12, 4, 0x0a, 2, 0x08, 1])]);

/**
 * The decoder re-reads the picture's encoding at every step: each layer
 * projects all 577 encoder states again, which costs more than the step
 * itself. This cuts the published decoder file in two without changing a
 * weight: `cross` computes everything that depends only on the encoder states
 * (once per formula), and `step` takes those tensors as inputs (once per
 * token). Throws when the graph is not shaped as expected; the caller then
 * runs the decoder whole.
 */
export function splitDecoder(bytes, states = "encoder_hidden_states") {
  let graph;
  const model = [...fields(bytes)];
  for (const [field, , , value, end] of model) if (field === 7) graph = [value, end];
  if (!graph) throw new Error("No graph in the decoder file.");
  const nodes = [], initializers = [], inputs = [], outputs = [], other = [];
  for (const [field, , start, value, end] of fields(bytes, ...graph)) {
    const chunk = bytes.subarray(start, end);
    if (field === 1) nodes.push({ chunk, inputs: strings(bytes, value, end, 1).filter(Boolean), outputs: strings(bytes, value, end, 2) });
    else if (field === 5) initializers.push({ chunk, name: strings(bytes, value, end, 8)[0] });
    else if (field === 11) inputs.push({ chunk, name: strings(bytes, value, end, 1)[0] });
    else if (field === 12) outputs.push({ chunk, name: strings(bytes, value, end, 1)[0] });
    else if (field !== 13) other.push(chunk); // value_info is dropped: the runtime infers it again
  }
  // constant: needs no input; early: needs only the encoder states.
  const constant = new Set(initializers.map((item) => item.name)), early = new Set([states]);
  for (const node of nodes) {
    if (node.inputs.every((name) => constant.has(name))) for (const name of node.outputs) constant.add(name);
    else if (node.inputs.every((name) => constant.has(name) || early.has(name))) {
      node.early = true;
      for (const name of node.outputs) early.add(name);
    }
  }
  const cut = [...new Set(nodes.filter((node) => !node.early).flatMap((node) => node.inputs.filter((name) => early.has(name))))];
  if (!cut.length || cut.includes(states) || outputs.some((output) => early.has(output.name)))
    throw new Error("The decoder does not separate from the encoder states.");
  const producer = new Map(nodes.flatMap((node) => node.outputs.map((name) => [name, node])));
  const part = (wanted, given, ins, outs) => {
    const kept = new Set(), pending = [...wanted];
    while (pending.length) {
      const name = pending.pop(), node = producer.get(name);
      if (!node || kept.has(node) || given.has(name)) continue;
      kept.add(node);
      pending.push(...node.inputs);
    }
    const used = new Set([...kept].flatMap((node) => node.inputs));
    const dropped = new Set(nodes.filter((node) => !kept.has(node)).flatMap((node) => node.inputs));
    // An initializer goes only when a removed node used it and no kept one does.
    const weights = initializers.filter((item) => used.has(item.name) || !dropped.has(item.name));
    const body = join([...nodes.filter((node) => kept.has(node)).map((node) => node.chunk), ...other,
      ...weights.map((item) => item.chunk), ...ins, ...outs]);
    return join(model.flatMap(([field, , start, , end]) => field === 7 ? message(7, [body]) : [bytes.subarray(start, end)]));
  };
  const given = new Set(cut);
  return {
    states: cut,
    cross: part(cut, new Set(), inputs.filter((input) => input.name === states).map((input) => input.chunk),
      cut.flatMap((name) => floatValue(12, name))),
    step: part(outputs.map((output) => output.name), given,
      [...inputs.filter((input) => input.name !== states).map((input) => input.chunk), ...cut.flatMap((name) => floatValue(11, name))],
      outputs.map((output) => output.chunk)),
  };
}

// --- picture to model input ---
// One axis of a triangle-filter resize that averages when shrinking, so thin
// strokes of a wide formula survive.
function weights(from, to) {
  const scale = from / to, support = Math.max(1, scale), taps = [];
  for (let x = 0; x < to; x++) {
    const centre = (x + 0.5) * scale;
    const first = Math.max(0, Math.floor(centre - support)), last = Math.min(from - 1, Math.ceil(centre + support));
    const tap = [];
    let sum = 0;
    for (let i = first; i <= last; i++) {
      const weight = Math.max(0, 1 - Math.abs((i + 0.5 - centre) / support));
      if (weight > 0) tap.push([i, weight]), sum += weight;
    }
    taps.push(tap.map(([i, weight]) => [i, weight / sum]));
  }
  return taps;
}
/** A grey picture { width, height, data } as the model's 3 × 384 × 384 input. */
export function pixelValues({ width, height, data }) {
  const across = weights(width, SIDE), down = weights(height, SIDE);
  const wide = new Float32Array(height * SIDE);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < SIDE; x++) {
      let value = 0;
      for (const [i, weight] of across[x]) value += data[y * width + i] * weight;
      wide[y * SIDE + x] = value;
    }
  const out = new Float32Array(3 * SIDE * SIDE);
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      let value = 0;
      for (const [i, weight] of down[y]) value += wide[i * SIDE + x] * weight;
      out[y * SIDE + x] = (value / 255 - 0.5) / 0.5;
    }
  out.copyWithin(SIDE * SIDE, 0, SIDE * SIDE);
  out.copyWithin(2 * SIDE * SIDE, 0, SIDE * SIDE);
  return out;
}

// --- tokens to text: GPT-2 byte-level BPE ---
function detokeniser(tokenizer) {
  const words = [], special = new Set();
  for (const [word, id] of Object.entries(tokenizer.model.vocab)) words[id] = word;
  for (const added of tokenizer.added_tokens ?? []) {
    words[added.id] = added.content;
    if (added.special) special.add(added.id);
  }
  const bytes = [], codes = [];
  for (const [from, to] of [[33, 126], [161, 172], [174, 255]]) for (let byte = from; byte <= to; byte++) bytes.push(byte), codes.push(byte);
  for (let byte = 0, extra = 0, printable = new Set(bytes); byte < 256; byte++)
    if (!printable.has(byte)) bytes.push(byte), codes.push(256 + extra++);
  const byteOf = new Map(codes.map((code, index) => [String.fromCodePoint(code), bytes[index]]));
  return (ids) => decoder.decode(Uint8Array.from(Array.from(ids.filter((id) => !special.has(id)).map((id) => words[id] ?? "").join(""),
    (character) => byteOf.get(character) ?? 63))).trim();
}

/**
 * @param ort the ONNX Runtime Web module
 * @param files { "encoder_model.onnx": bytes, "decoder_model.onnx": bytes, "tokenizer.json": bytes or text }
 * @returns {Promise<{ read(image, cancelled): Promise<{ latex: string, tokens: number, capped: boolean }>, split: boolean, close(): Promise<void> }>}
 */
export async function createFormulaReader(ort, files, { maxTokens = 256 } = {}) {
  const options = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
  const tokenizer = files["tokenizer.json"];
  const detokenise = detokeniser(JSON.parse(typeof tokenizer === "string" ? tokenizer : decoder.decode(tokenizer)));
  const sessions = [];
  const open = async (bytes) => {
    const session = await ort.InferenceSession.create(bytes, options);
    sessions.push(session);
    return session;
  };
  const encode = await open(files["encoder_model.onnx"]);
  let cross = null, step, states = [];
  try {
    const parts = splitDecoder(files["decoder_model.onnx"]);
    cross = await open(parts.cross);
    step = await open(parts.step);
    states = parts.states;
  } catch {
    cross = null;
    step = await open(files["decoder_model.onnx"]);
  }
  return {
    split: Boolean(cross),
    // cancelled: asked before every token, since a long formula takes many
    // seconds; when it resolves to true the reading so far comes back as capped.
    async read(image, cancelled) {
      const picture = new ort.Tensor("float32", pixelValues(image), [1, 3, SIDE, SIDE]);
      const hidden = (await encode.run({ pixel_values: picture })).last_hidden_state;
      const context = cross ? await cross.run({ encoder_hidden_states: hidden }) : { encoder_hidden_states: hidden };
      const ids = [START];
      let capped = true;
      while (ids.length <= maxTokens && !await cancelled?.()) {
        const input = new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]);
        const { logits } = await step.run({ input_ids: input, ...context });
        const size = logits.dims[2], from = (ids.length - 1) * size, values = logits.data;
        let best = 0;
        for (let k = 1; k < size; k++) if (values[from + k] > values[from + best]) best = k;
        if (best === END) {
          capped = false;
          break;
        }
        ids.push(best);
      }
      return { latex: detokenise(ids.slice(1)), tokens: ids.length - 1, capped };
    },
    async close() {
      for (const session of sessions) await session.release?.();
    },
  };
}
