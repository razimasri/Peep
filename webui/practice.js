import { questions } from "./questions.js";

const form = document.querySelector("#question");
const progress = document.querySelector("#progress");
const progressLabel = document.querySelector("#progress-label");
const topic = document.querySelector("#topic");
const prompt = document.querySelector("#prompt");
const choices = document.querySelector("#choices");
const feedback = document.querySelector("#feedback");
const check = document.querySelector("#check");
const next = document.querySelector("#next");
const summary = document.querySelector("#summary");
const score = document.querySelector("#score");
const restart = document.querySelector("#restart");

let current = 0;
let correct = 0;

function showQuestion() {
  const question = questions[current];
  progress.value = current;
  progressLabel.textContent = `Question ${current + 1} of ${questions.length}`;
  topic.textContent = question.topic;
  prompt.textContent = question.prompt;
  feedback.textContent = "";
  check.hidden = false;
  check.disabled = true;
  next.hidden = true;

  choices.replaceChildren(...question.choices.map((choice, index) => {
    const label = document.createElement("label");
    label.className = "choice";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "choice";
    radio.value = index;
    label.append(radio, choice);
    return label;
  }));
}

choices.addEventListener("change", () => {
  check.disabled = false;
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const selection = new FormData(form).get("choice");
  if (check.disabled || selection === null) return;

  const question = questions[current];
  const matches = Number(selection) === question.answer;
  correct += Number(matches);
  feedback.textContent = `${matches ? "Correct." : `Correct answer: ${question.choices[question.answer]}.`} ${question.explanation}`;
  progress.value = current + 1;
  for (const input of choices.querySelectorAll("input")) input.disabled = true;
  check.disabled = true;
  check.hidden = true;
  next.hidden = false;
  next.textContent = current + 1 === questions.length ? "See results →" : "Next question →";
  next.focus();
});

next.addEventListener("click", () => {
  current += 1;
  if (current < questions.length) {
    showQuestion();
    prompt.focus();
    return;
  }

  form.hidden = true;
  progressLabel.textContent = `${questions.length} of ${questions.length} complete`;
  summary.hidden = false;
  score.textContent = `You answered ${correct} of ${questions.length} questions correctly.`;
  summary.querySelector("h2").focus();
});

restart.addEventListener("click", () => {
  current = 0;
  correct = 0;
  summary.hidden = true;
  form.hidden = false;
  showQuestion();
  prompt.focus();
});

progress.max = questions.length;
showQuestion();
