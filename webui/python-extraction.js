import { ExtractionClient } from "./extraction-client.js";
const status = document.querySelector("#progress");
const client = new ExtractionClient(({ phase }) => { status.textContent = phase.replaceAll("_", " "); });
const run = document.querySelector("#run");
const cancel = document.querySelector("#cancel");
cancel.onclick = () => client.cancel();

document.querySelector("#python-extraction").onsubmit = async (event) => {
  event.preventDefault();
  run.disabled = true;
  cancel.disabled = false;
  const output = document.querySelector("#results");
  output.replaceChildren();
  document.querySelector("#provenance").textContent = "";
  try {
    const result = await client.extract(document.querySelector("#paper").files[0], document.querySelector("#scheme").files[0]);
    status.textContent = result.status === "failed" ? result.errors.map((error) => error.message).join(" ") : `${result.questions.length} ${result.questions.length === 1 ? "question" : "questions"} extracted · ${result.status}`;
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
        blocks(part.blocks, parent);
        for (const choice of part.choices) {
          const section = document.createElement("section");
          const label = document.createElement("strong"); label.textContent = choice.label;
          section.append(label); blocks(choice.blocks, section); parent.append(section);
        }
        parts(part.parts, parent);
      }
    }
    for (const question of result.questions ?? []) {
      const article = document.createElement("article");
      const heading = document.createElement("h2"); heading.textContent = `Question ${question.label}`;
      article.append(heading); parts(question.parts, article); output.append(article);
    }
    document.querySelector("#provenance").textContent = JSON.stringify(result, null, 2);
  } catch (error) { status.textContent = error.message; }
  finally { run.disabled = false; cancel.disabled = true; }
};
