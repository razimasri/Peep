import { ExtractionClient } from "./extraction-client.js";
const status = document.querySelector("#progress");
let activeName = "";
const phases = { loading_runtime: "Starting Python", loading_dependencies: "Loading dependencies", ready: "Ready", classifying: "Reading paper identity", extracting: "Extracting", serializing: "Preparing results" };
const client = new ExtractionClient(({ phase }) => {
  status.textContent = `${activeName}: ${phases[phase] ?? phase}`;
});
const run = document.querySelector("#run");
const cancel = document.querySelector("#cancel");
const clear = document.querySelector("#clear-results");
const download = document.querySelector("#download-results");
const output = document.querySelector("#results");
let cancelled = false;
let completed = [];
let urls = [];
let downloadURL;

function showView(name) {
  for (const section of document.querySelectorAll("[data-workspace-view]")) {
    section.hidden = section.dataset.workspaceView !== name;
  }
  for (const button of document.querySelectorAll(".sidebar nav [data-view]")) {
    if (button.dataset.view === name) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
}
for (const button of document.querySelectorAll("[data-view]")) {
  button.onclick = () => showView(button.dataset.view);
}
document.querySelector("#add-papers").onclick = () => {
  showView("papers");
  document.querySelector("#paper").click();
};

function searchResults() {
  const term = document.querySelector("#desk-search").value.trim().toLowerCase();
  let visible = 0;
  for (const panel of output.children) {
    panel.hidden = Boolean(term) && !panel.textContent.toLowerCase().includes(term);
    if (!panel.hidden) visible++;
  }
  document.querySelector("#search-empty").hidden = !completed.length || !term || visible > 0;
}
document.querySelector("#global-search").onsubmit = (event) => { event.preventDefault(); showView("questions"); searchResults(); };
document.querySelector("#desk-search").oninput = () => { showView("questions"); searchResults(); };

function refreshWorkspace() {
  const files = [...document.querySelector("#paper").files];
  document.querySelector("#paper-total").textContent = files.length;
  document.querySelector("#extracted-total").textContent = completed.filter((item) => item.status !== "failed").length;
  document.querySelector("#question-total").textContent = completed.reduce((sum, item) => sum + (item.questions?.length ?? 0), 0);
  document.querySelector("#review-total").textContent = completed.filter((item) => item.status !== "succeeded").length;
  document.querySelector("#selection-summary").textContent = files.length ? `${files.length} ${files.length === 1 ? "paper" : "papers"} selected` : "No papers selected";
  document.querySelector("#empty-results").hidden = Boolean(completed.length);
  const list = document.querySelector("#session-papers");
  list.replaceChildren();
  if (!files.length) {
    const empty = document.createElement("li"); empty.className = "empty";
    empty.textContent = "No papers selected. Add your PDFs to get started.";
    list.append(empty);
  }
  for (const file of files) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    const result = completed.findLast((entry) => entry.filename === file.name);
    button.textContent = `${file.name} | ${result ? result.status : "Ready to extract"}`;
    button.onclick = () => showView(result ? "questions" : "papers");
    item.append(button); list.append(item);
  }
  searchResults();
}
document.querySelector("#paper").onchange = refreshWorkspace;

function refreshDownload() {
  if (downloadURL) URL.revokeObjectURL(downloadURL);
  download.hidden = !completed.length;
  if (!completed.length) return;
  downloadURL = URL.createObjectURL(new Blob([JSON.stringify(completed, null, 2)], { type: "application/json" }));
  download.href = downloadURL;
  document.querySelector("#provenance").textContent = JSON.stringify(completed, null, 2);
}
cancel.onclick = () => { cancelled = true; client.cancel(); };
clear.onclick = () => {
  for (const url of urls) URL.revokeObjectURL(url);
  urls = [];
  completed = [];
  output.replaceChildren();
  document.querySelector("#provenance").textContent = "";
  refreshDownload();
  refreshWorkspace();
  status.textContent = "No papers extracted yet.";
};

function showResult(file, result) {
  const panel = document.createElement("section");
  panel.className = "practice paper-result";
  panel.dataset.status = result.status;
  const title = document.createElement("h2"); title.textContent = file.name;
  const source = document.createElement("a");
  const url = URL.createObjectURL(file); urls.push(url);
  source.href = url; source.target = "_blank"; source.rel = "noopener"; source.textContent = "Open original PDF";
  const summary = document.createElement("p");
  summary.textContent = result.status === "failed" ? result.errors.map((error) => error.message).join(" ") : `${result.questions.length} ${result.questions.length === 1 ? "question" : "questions"} extracted | ${result.status}`;
  panel.append(title, source, summary);
  const diagnostics = result.runs?.flatMap((item) => item.diagnostics) ?? [];
  if (diagnostics.length) {
    const details = document.createElement("details");
    const label = document.createElement("summary"); label.textContent = "Extraction diagnostics";
    const text = document.createElement("pre"); text.textContent = JSON.stringify(diagnostics, null, 2);
    details.append(label, text); panel.append(details);
  }
    function blocks(items, parent) {
      for (const block of items) {
        const text = document.createElement("p");
        text.textContent = block.runs.map((run) => run.text ?? run.latex ?? "").join("");
        parent.append(text);
        if (block.table) {
          const table = document.createElement("table");
          for (const row of block.table.cells) {
            const tr = document.createElement("tr");
            for (const value of row) { const td = document.createElement("td"); td.textContent = value ?? ""; tr.append(td); }
            table.append(tr);
          }
          parent.append(table);
        }
        if (block.asset) {
          const asset = result.assets.find((item) => item.path === block.asset.path);
          if (asset?.media_type === "image/svg+xml") {
            const image = document.createElement("img");
            image.src = `data:image/svg+xml;base64,${asset.base64}`;
            image.alt = "Extracted diagram";
            parent.append(image);
          }
        }
      }
    }
    function parts(items, parent) {
      for (const part of items) {
        if (part.path) {
          const heading = document.createElement("h3");
          heading.textContent = part.path;
          parent.append(heading);
        }
        blocks(part.blocks, parent);
        for (const choice of part.choices) {
          const section = document.createElement("section");
          const label = document.createElement("strong"); label.textContent = choice.label;
          section.append(label); blocks(choice.blocks, section); parent.append(section);
        }
        parts(part.parts, parent);
      }
    }

  const answers = new Map((result.records?.mark_entry ?? []).map((entry) => [entry.printed_label, entry.answer_text]));
  for (const question of result.questions ?? []) {
    const article = document.createElement("article");
    const heading = document.createElement("h2"); heading.textContent = `Question ${question.label}`;
    article.append(heading); parts(question.parts, article);
    if (answers.has(question.label)) {
      const answer = document.createElement("p"); answer.textContent = `Mark scheme answer: ${answers.get(question.label)}`;
      article.append(answer);
    }
    panel.append(article);
  }
  output.append(panel);
  completed.push({ filename: file.name, ...result });
  refreshDownload();
  refreshWorkspace();
}

document.querySelector("#python-extraction").onsubmit = async (event) => {
  event.preventDefault();
  const files = [...document.querySelector("#paper").files];
  const schemes = [...document.querySelector("#scheme").files];
  const router_path = document.querySelector("#router-path").value;
  if (!files.length) return;
  showView("questions");
  run.disabled = true; clear.disabled = true; cancel.disabled = false;
  cancelled = false;
  let successful = 0;
  try {
    for (const [index, file] of files.entries()) {
      if (cancelled) break;
      activeName = `${index + 1}/${files.length} ${file.name}`;
      status.textContent = `${activeName}: Preparing`;
      // File association only; Python validates identities and runs all extraction.
      const expected = file.name.replace("_qp_", "_ms_").toLowerCase();
      const scheme = schemes.find((item) => item.name.toLowerCase() === expected) ?? null;
      const result = await client.extract(file, scheme, { router_path });
      showResult(file, result);
      if (result.status !== "failed") successful++;
    }
    status.textContent = `${successful} of ${files.length} papers extracted. Review the results below.`;
  } catch (error) { status.textContent = error.message; }
  finally { run.disabled = false; clear.disabled = false; cancel.disabled = true; }
};
