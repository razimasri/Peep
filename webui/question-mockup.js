const sampleQuestions = [
  {
    subject: "Biology", topic: "Photosynthesis", title: "Gas uptake in a leaf",
    prompt: "A plant is in bright light and is photosynthesising faster than it respires. Which gas is taken in overall by its leaves?",
    choices: ["Carbon dioxide", "Nitrogen", "Oxygen", "Water vapour"],
    answer: "A. Carbon dioxide. The plant uses more carbon dioxide in photosynthesis than it releases through respiration.",
  },
  {
    subject: "Physics", topic: "Density", title: "Density of a metal block",
    prompt: "A metal block has a mass of 240 g and a volume of 80 cm³. What is its density?",
    choices: ["0.33 g/cm³", "3.0 g/cm³", "160 g/cm³", "19,200 g/cm³"],
    answer: "B. 3.0 g/cm³. Divide the mass, 240 g, by the volume, 80 cm³.",
  },
  {
    subject: "Chemistry", topic: "Separation", title: "Separating sand and salt",
    prompt: "A student adds water to a mixture of sand and salt. Which step removes the sand from the mixture?",
    choices: ["Evaporation", "Chromatography", "Filtration", "Crystallisation"],
    answer: "C. Filtration. The sand stays in the filter while dissolved salt passes through with the water.",
  },
  {
    subject: "Physics", topic: "Electric circuits", title: "Current in a series circuit",
    prompt: "Two lamps are connected in series. The current through the first lamp is 0.3 A. What is the current through the second?",
    choices: ["0 A", "0.15 A", "0.3 A", "0.6 A"],
    answer: "C. 0.3 A. A series circuit has one path, so the current is the same through both lamps.",
  },
  {
    subject: "Biology", topic: "Cells", title: "Movement across a membrane",
    prompt: "Which process describes the net movement of water across a partially permeable membrane?",
    choices: ["Active transport", "Osmosis", "Respiration", "Transpiration"],
    answer: "B. Osmosis is the net movement of water through a partially permeable membrane.",
  },
];

const root = document.querySelector("#question-mockup");
const search = document.querySelector("#mock-search");
const subject = document.querySelector("#mock-subject");
const list = document.querySelector("#mock-list");
const count = document.querySelector("#mock-count");
const title = document.querySelector("#mock-question-title");
const topic = document.querySelector("#mock-topic");
const choices = document.querySelector("#mock-choices");
const answer = document.querySelector("#mock-answer");
let selected;

function showQuestion(question) {
  selected = question;
  for (const [index, button] of list.querySelectorAll("button").entries()) {
    if (visibleQuestions[index] === question) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
  topic.textContent = question ? `${question.subject} · ${question.topic}` : "";
  title.textContent = question?.prompt ?? "No matching questions";
  choices.replaceChildren(...(question?.choices ?? []).map((text) => {
    const item = document.createElement("li");
    item.textContent = text;
    return item;
  }));
  answer.hidden = !question;
  answer.open = false;
  document.querySelector("#mock-explanation").textContent = question?.answer ?? "";
}

let visibleQuestions = [];

function showMatches() {
  const term = search.value.trim().toLowerCase();
  visibleQuestions = sampleQuestions.filter((question) =>
    (!subject.value || question.subject === subject.value) &&
    [question.title, question.prompt, question.topic, question.subject].join(" ").toLowerCase().includes(term));
  count.textContent = `${visibleQuestions.length} ${visibleQuestions.length === 1 ? "question" : "questions"}`;
  list.replaceChildren(...visibleQuestions.map((question) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const label = document.createElement("strong");
    label.textContent = question.title;
    const hint = document.createElement("span");
    hint.textContent = `${question.subject} · ${question.topic}`;
    button.append(label, hint);
    button.addEventListener("click", () => {
      showQuestion(question);
      title.focus();
    });
    item.append(button);
    return item;
  }));
  showQuestion(visibleQuestions.includes(selected) ? selected : visibleQuestions[0]);
}

search.addEventListener("input", showMatches);
subject.addEventListener("change", showMatches);

export function showQuestionMockup(folder) {
  document.querySelector("#mock-folder").textContent = folder;
  search.value = "";
  subject.value = "";
  selected = undefined;
  showMatches();
  root.hidden = false;
  document.querySelector("#mock-title").focus();
}
