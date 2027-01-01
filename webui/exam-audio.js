import { listeningSampleRate, listeningWav } from "./exam-wav.js";
import { saveFile } from "./exam-files.js";
import { digest, element, paperKey } from "./ui.js";

export function readClips(value) {
  return (Array.isArray(value) ? value : []).filter(clip =>
    typeof clip?.source === "string" && /^[a-f0-9]{64}$/.test(clip.source) && Number.isFinite(clip.start) &&
    Number.isFinite(clip.end) && clip.start >= 0 && clip.end > clip.start
  ).map(({ source, start, end, questions }) => ({
    source, start, end,
    ...(Array.isArray(questions) && { questions: [...new Set(questions.filter(Number.isSafeInteger))] }),
  }));
}

export async function decodeRecording(original, library, audio, cancelled) {
  if (!original) throw new Error("The original recording is not in the open library.");
  const file = await library.files.repositoryFile(original.path);
  const bytes = await file?.arrayBuffer();
  if (!bytes || await digest(bytes) !== original.sha256) throw new Error("The original recording is missing or has changed.");
  if (cancelled()) throw new DOMException("Audio operation cancelled.", "AbortError");
  return audio.decodeAudioData(bytes);
}

export function examAudio({ bank, title, items, clips, save }) {
  const dialog = document.getElementById("exam-audio-dialog");
  const source = document.getElementById("exam-audio-source");
  const start = document.getElementById("exam-audio-start");
  const end = document.getElementById("exam-audio-end");
  const proposalList = document.getElementById("exam-audio-proposals");
  const list = document.getElementById("exam-audio-clips");
  const status = document.getElementById("exam-audio-status");
  const stopButton = document.getElementById("exam-audio-stop");
  const suggest = document.getElementById("exam-audio-suggest");
  const download = document.getElementById("exam-audio-download");
  const playAll = document.getElementById("exam-audio-play");
  let context, playback = 0, opening = 0, proposals = [], unresolved = [];
  let recordings = new Map();

  function stop() {
    playback++;
    if (context) void context.close().catch(() => {});
    context = null;
    stopButton.disabled = true;
  }

  const decode = (source, library, audio, run) =>
    decodeRecording(recordings.get(source), library, audio, () => run !== playback || library !== bank());

  async function play(sequence) {
    stop();
    const run = playback, library = bank();
    try {
      const audio = context = new AudioContext();
      stopButton.disabled = false;
      await audio.resume();
      let decoded, previous;
      for (const [index, clip] of sequence.entries()) {
        if (run !== playback || !dialog.open || library !== bank()) return;
        if (clip.source !== previous) {
          status.textContent = `Opening recording for clip ${index + 1}…`;
          decoded = await decode(clip.source, library, audio, run);
          previous = clip.source;
        }
        if (run !== playback) return;
        if (clip.end > decoded.duration) throw new Error("The clip ends after the recording.");
        status.textContent = `Playing clip ${index + 1} of ${sequence.length}.`;
        const node = audio.createBufferSource();
        node.buffer = decoded;
        node.connect(audio.destination);
        // Closing the context stops output; the close event also releases
        // this wait if the browser does not dispatch ended on shutdown.
        await new Promise(resolve => {
          const finished = () => {
            audio.removeEventListener("statechange", closed);
            node.disconnect();
            resolve();
          };
          const closed = () => { if (audio.state === "closed") finished(); };
          audio.addEventListener("statechange", closed);
          node.onended = finished;
          node.start(0, clip.start, clip.end - clip.start);
        });
      }
      if (run === playback) { stop(); status.textContent = "Preview finished."; }
    } catch (error) {
      if (run === playback) { stop(); status.textContent = error.message; }
    }
  }

  stopButton.onclick = () => { stop(); status.textContent = "Preview stopped."; };
  dialog.addEventListener("close", () => { opening++; stop(); });
  playAll.onclick = () => void play(clips());
  download.onclick = async () => {
    const sequence = clips();
    if (!sequence.length) return;
    stop();
    const run = playback, library = bank(), name = title();
    stopButton.disabled = false;
    status.textContent = "Preparing WAV…";
    try {
      const audio = new OfflineAudioContext(2, 1, listeningSampleRate);
      const file = await listeningWav(sequence, source => decode(source, library, audio, run));
      if (run !== playback || library !== bank() || !dialog.open) return;
      saveFile(file, name + " listening", "wav");
      status.textContent = "WAV downloaded.";
    } catch (error) {
      if (run === playback) status.textContent = `Could not export WAV: ${error.message}`;
    } finally {
      if (run === playback) stop();
    }
  };

  function describe(clip) {
    const name = recordings.get(clip.source)?.name ?? "Original unavailable";
    const questions = clip.questions?.length ? ` · Source Q${clip.questions.join(", Q")}` : "";
    return name + questions;
  }

  function control(label, action, disabled = false) {
    const button = element("button", label);
    button.type = "button";
    button.disabled = disabled;
    button.onclick = action;
    return button;
  }

  function addProposed(selected) {
    const ordered = clips();
    const added = selected.filter(clip => !ordered.some(existing =>
      existing.source === clip.source && (existing.start === clip.start && existing.end === clip.end ||
      clip.questions?.some(question => existing.questions?.includes(question)))));
    if (added.length) update([...ordered, ...added]);
    status.textContent = added.length ? `Added ${added.length} proposed clips.` : "These questions already have clips from this recording.";
  }

  function timeField(label, value) {
    const field = element("label", label + " ");
    const input = element("input");
    input.type = "number";
    input.step = "any";
    input.min = 0;
    input.value = value;
    field.append(input);
    return [field, input];
  }

  function draw() {
    const ordered = clips();
    playAll.disabled = download.disabled = !ordered.length;
    proposalList.replaceChildren(...proposals.map(clip => {
      const row = element("li", `${describe(clip)} · ${clip.start}–${clip.end} s `);
      row.append(control("Preview proposal", () => void play([clip])),
        control("Add this clip", () => addProposed([clip])));
      return row;
    }), ...unresolved.map(label => element("li", `No unique span: ${label}`, "muted")));
    list.replaceChildren(...ordered.map((clip, index) => {
      const row = element("li", describe(clip) + " ");
      const [startField, clipStart] = timeField("Start (s)", clip.start);
      const [endField, clipEnd] = timeField("End (s)", clip.end);
      function adjusted() {
        const [changed] = readClips([{ ...clip, start: clipStart.valueAsNumber, end: clipEnd.valueAsNumber }]);
        if (!changed) status.textContent = "Enter an end time after the start time.";
        return changed;
      }
      function move(to) {
        const next = [...ordered];
        next.splice(index, 1);
        next.splice(to, 0, clip);
        update(next);
      }
      row.append(startField, endField, control("Apply times", () => {
        const changed = adjusted();
        if (changed) update(ordered.map((entry, i) => i === index ? changed : entry));
      }), control("Preview", () => {
        const changed = adjusted();
        if (changed) void play([changed]);
      }, !recordings.has(clip.source)),
      control("Move up", () => move(index - 1), index === 0),
      control("Move down", () => move(index + 1), index === ordered.length - 1),
      control("Remove", () => update(ordered.filter((_, i) => i !== index))));
      return row;
    }));
  }

  function update(ordered) {
    stop();
    save(ordered);
    status.textContent = "";
    draw();
  }

  document.getElementById("exam-audio-add").onclick = () => {
    const added = readClips([{ source: source.value, start: start.valueAsNumber, end: end.valueAsNumber }]);
    if (!added.length || !recordings.has(source.value)) {
      status.textContent = "Choose a recording and enter an end time after the start time.";
      return;
    }
    update([...clips(), ...added]);
  };

  suggest.onclick = () => addProposed(proposals);

  return {
    async open() {
      const generation = ++opening, library = bank();
      const asked = items().flatMap(item => item.question ?? []);
      recordings = new Map();
      proposals = [];
      unresolved = [];
      suggest.disabled = true;
      source.replaceChildren();
      status.textContent = "Looking for recordings for this exam’s papers…";
      draw();
      dialog.showModal();
      try {
        const papers = new Map(), sources = new Map();
        for (const question of asked) {
          const identity = JSON.stringify(question.entries.map(({ paper }) => paper));
          if (!papers.has(identity)) papers.set(identity, await library.relatedSources(question));
          sources.set(question.key, papers.get(identity));
          if (generation !== opening || library !== bank()) return;
        }
        const existing = clips();
        const held = await library.lookupSources(existing.map(({ source }) => ({ sha256: source })));
        if (generation !== opening || library !== bank()) return;
        const documents = [...papers.values()].flat();
        const isAudio = doc => doc.media_type?.startsWith("audio/");
        const available = documents.filter(isAudio);
        recordings = new Map([...available, ...held.documents.filter(isAudio)].map(doc => [doc.sha256, doc]));
        const proposed = new Map();
        for (const question of asked) {
          const related = sources.get(question.key);
          const identities = new Set(question.entries.map(({ paper }) => paperKey(paper)));
          const matches = related.filter(doc => isAudio(doc) && doc.papers?.some(key => identities.has(key)));
          const possible = matches.flatMap(doc => {
            const evidence = doc.identification?.confirmation?.heard;
            const spans = evidence?.alignment?.spans;
            if (!Array.isArray(spans) || !related.some(original => original.sha256 === evidence.transcript)) return [];
            return spans.filter(span => Array.isArray(span?.questions) && span.questions.includes(Number(question.label)))
              .map(span => ({ source: doc.sha256, start: span.start, end: span.end, questions: span.questions }));
          });
          const unique = new Map(readClips(possible).map(clip => [JSON.stringify(clip), clip]));
          if (unique.size !== 1) {
            const label = `Q${question.label}${question.name ? " · " + question.name : ""}`;
            if (!unresolved.includes(label)) unresolved.push(label);
            continue;
          }
          for (const [key, clip] of unique) proposed.set(key, clip);
        }
        proposals = [...proposed.values()];
        suggest.disabled = !proposals.length;
        source.replaceChildren(...[...recordings.values()].map(doc => new Option(doc.name, doc.sha256)));
        status.textContent = asked.length ? `${proposals.length} proposed clips; ${unresolved.length} questions without a unique span.`
          : "Add questions to the exam to find recordings for their source papers.";
        draw();
      } catch (error) {
        if (generation === opening && library === bank()) status.textContent = error.message;
      }
    },
    close() {
      if (!dialog.open) return;
      stop();
      dialog.close();
    },
  };
}
