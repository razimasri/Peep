// How hard candidates found each question, from what an examiner report says of
// it: a published percentage where there is one, otherwise the stock phrases
// examiners use ("well answered", "few candidates were able to"). Nothing is
// judged from the topic, and a comment that says neither, or both, is left open.
// Pure: no DOM, no database, no AI. The list of phrases came from the comments
// on 8,493 questions in 214 Cambridge reports.
export const PHRASES = 1;
// A percentage of right answers as a level.
export const EASY_FROM = 75, HARD_BELOW = 50;
export const levelOfPercent = percent => percent >= EASY_FROM ? "easy" : percent < HARD_BELOW ? "hard" : "medium";

const all = "(?:nearly all|almost all|virtually all|all|most|the (?:vast |great |large )?majority of|a (?:very )?large majority of|the overwhelming majority of)";
const who = "(?:the )?(?:candidates|students|learners|responses|answers)";
const well = "(?:(?:very|extremely|generally|usually|often|particularly|exceptionally|mostly) )*";
const done = "(?:answered|done|attempted|known|understood|handled|tackled|completed)";
// Weaker praise, or praise and blame for different candidates.
const MEDIUM = [
  `\\b(?:quite|reasonably|fairly|moderately|relatively) (?:well|successful\\w*)\\b`, `\\b(?:mixed|variable|varying|varied) (?:success|response|responses|quality|performance|results)\\b`,
  `\\b(?:answered|done) (?:well |correctly )?with (?:mixed|varying|variable|some)\\b`, `\\bsome confusion\\b`,
  `\\b(?:difficult|challenging|demanding|problematic) (?:for|by) (?:some|a few|a number of|weaker|less able|lower)`,
  `\\bsome (?:candidates|students|learners)[^.;]{0,30}\\b(?:found (?:it|this)|struggled|had difficulty|had problems|confused|were unable)\\b`,
  `\\b(?:around|about|approximately|just over|just under|over|only)? ?half (?:of )?(?:the )?(?:candidates|students|learners)\\b`,
  `\\b(?:well|correctly) (?:answered )?by (?:some|many|a number of|stronger|the stronger|more able|the more able|better|higher|the most able)\\b`,
  `\\bnot all (?:candidates|students|learners)\\b`,
  `\\bmany (?:candidates|students|learners)(?: were able to)? (?:correctly|answered|gained|scored|identified|gave (?:the|a) correct)`,
];
const EASY = [
  `(?<!not )(?<!not very )(?<!not generally )(?<!less )(?<!quite )(?<!reasonably )(?<!fairly )(?<!relatively )(?<!moderately )\\bwell[- ]${done}\\b`,
  `\\b${done} ${well}(?:well|successfully|correctly)\\b`,
  `\\b${all} ${who}[^.;]{0,40}\\b(?:correct\\w*|well|success\\w*|(?:full|high|maximum) (?:marks|credit)|were able|knew|understood|had no (?:difficulty|problems?|trouble)|could|gained|scored)\\b`,
  `\\b(?:questions?|parts?|items?|this|it|they)\\b[^.;]{0,30}\\b(?:was|were|proved|proving|be) (?:generally |very |a |relatively )*(?:straightforward|accessible)\\b`,
  `\\b(?:accessible to (?:all|most|nearly all|almost all)|high[- ]scoring|proved easy|found easy|(?:the )?(?:easiest|best answered))\\b`,
  `\\b(?:few|no|little) (?:real |major |significant |particular )?(?:problems|difficulties|difficulty)\\b`, `\\bvery few (?:errors|mistakes|incorrect)\\b`,
  `\\b(?:candidates|students|learners) (?:performed|did|scored) (?:very |extremely |generally )?well\\b`,
];
const HARD = [
  `\\b(?:poorly|badly|less well|least well|worst|not (?:at all |very |generally |particularly |always )?well)[- ]${done}\\b`, `\\b(?:${done}|performed) (?:very |rather |generally )?(?:poorly|badly)\\b`,
  `\\b(?:not|n't|rarely|seldom) (?:\\w+ )?${done} (?:\\w+ )?(?:well|successfully|correctly)\\b`, `\\bleast (?:successful\\w*|accessible)\\b`,
  `\\b(?:proved|proving|found)\\b[^.;]{0,40}\\b(?:difficult|challenging|demanding|problematic|hardest)\\b`,
  `\\b(?:question|part|item|this|it)\\b[^.;]{0,20}\\b(?:was|were) (?:a |the |very |more |most |particularly |extremely |quite )*(?:difficult|challenging|demanding|problematic|hardest)\\b`,
  `(?<!a )(?<!quite )(?<!a very )\\b(?:very |only a |only a very |relatively |too )?few (?:${who} )?(?:of (?:the )?candidates )?(?:were able|could|answered|gained|scored|gave|correctly|knew|understood|realised|recognised|achieved|identified|were successful|managed|obtained|got)\\b`,
  `(?<!a )\\b(?:very |relatively |only a )?few (?:fully |completely |totally )?correct (?:answers|responses|solutions)\\b`,
  `\\b(?:not many|hardly any|almost no|no) (?:candidates|students|learners)[^.;]{0,30}\\b(?:able|correct\\w*|gained|knew|scored)\\b`,
  `\\b(?:many|most|the majority of|a majority of|large numbers? of|a large number of) (?:of the )?(?:candidates|students|learners)[^.;]{0,30}\\b(?:struggled|were unable|failed|found (?:it|this)|did not|had (?:difficulty|problems)|incorrectly|were (?:confused|unsure|guessing)|appeared to be guessing|confused)\\b`,
  `\\bby (?:only |just )?(?:a )?(?:small |very small )?(?:minority|few)\\b`,
  `\\bcandidates (?:struggled|found (?:it|this)[^.;]{0,20}difficult)\\b`, `\\b(?:not widely|not well) known\\b`, `\\bmore candidates (?:chose|opted for|selected) (?:the )?(?:incorrect|wrong)`, `\\bless than half\\b`,
];
const compile = list => new RegExp(list.join("|"), "i");
const signals = { hard: compile(HARD), medium: compile(MEDIUM), easy: compile(EASY) };
// Too few answered to say: an option few chose, or a question left out.
const UNTRIED = /\btoo few (?:responses|candidates|answers|entries)\b|\bfew responses to this\b|\bnot (?:been )?(?:attempted|chosen) by\b|\bdiscounted\b|\bno (?:candidates|responses)\b.{0,30}\b(?:question|option)\b/i;

const sentencesOf = text => text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z(“‘"'0-9])/).filter(Boolean);

function phraseIn(sentence) {
  const found = {};
  // A hard phrase about some or weaker candidates is medium; so is praise so limited.
  let rest = sentence;
  for (const level of ["medium", "hard", "easy"]) {
    const match = rest.match(signals[level]);
    if (!match) continue;
    found[level] = match[0];
    rest = rest.replace(match[0], " | ");
  }
  return found;
}

// Published figures: right answers, and how many chose each option.
function figuresIn(sentence, answer) {
  const figures = [];
  for (const { 0: text, groups } of sentence.matchAll(/(?<bound>about|around|almost|nearly|approximately|roughly|over|more than|at least|less than|under|fewer than|only|just)?\s*(?<!\d)(?<percent>\d{1,3}(?:\.\d+)?) ?(?:%|per ?cent)(?: of)?(?: the)?(?: all)?(?: candidates| students| learners)? (?<rest>[^.;,]{0,60})/gi)) {
    const percent = Number(groups.percent), rest = groups.rest;
    if (percent > 100 || !/^(?:who )?(?:chose|choosing|selected|selecting|opted for|answered|answering|gave|giving|picked|got|thought)\b/i.test(rest)) continue;
    const bound = /over|more|least/i.test(groups.bound ?? "") ? "at_least" : /less|under|fewer/i.test(groups.bound ?? "") ? "at_most"
      : /only|just|^$/i.test(groups.bound ?? "") ? "exact" : "about";
    // "chose either B or C" is no option's own figure.
    const option = /\b[A-E],? (?:or|and) [A-E]\b/.test(rest) ? undefined : rest.match(/\b(?:option |answer |key |distractor )?([A-E])\b(?![’'])/)?.[1];
    const right = /\bcorrect(?:ly)?\b|\bright\b/i.test(rest) && !/\bincorrect/i.test(rest);
    if (right || (option && option === answer)) figures.push({ measure: "correct", percent, bound });
    if (option) figures.push({ measure: "option", option, percent, bound });
    if (!right && !option) continue;
  }
  const by = sentence.match(/\boption ([A-E]) was answered correctly by (\d{1,3}) ?(?:%|per ?cent)|\banswered correctly by (?:(?:only|just) )?(\d{1,3}) ?(?:%|per ?cent)/i);
  if (by) {
    figures.push({ measure: "correct", percent: Number(by[2] ?? by[3]), bound: "exact" });
    if (by[1]) figures.push({ measure: "option", option: by[1], percent: Number(by[2]), bound: "exact" });
  }
  return figures;
}

// The comments on one question by part: "(a)", "(b)(ii)" at the start of a
// paragraph, and "(i)" under the letter before it. Paths as question_part's.
export function byPart(paragraphs) {
  const parts = [];
  let path = "", letter = "";
  for (const text of paragraphs) {
    const label = text.match(/^\s*((?:\((?:[a-z]|[ivx]+)\)\s*)+)/)?.[1] ?? "";
    const names = [...label.matchAll(/\(([a-z]+)\)/g)].map(([, name]) => name);
    if (names.length) {
      const roman = /^[ivx]+$/.test(names[0]) && !(names[0] === "i" && letter === "h") && !(names[0].length === 1 && names[0] !== "i" && !path.includes("/"));
      if (names.length === 1 && roman) path = letter ? letter + "/" + names[0] : names[0];
      else { letter = names[0]; path = names.slice(0, 2).join("/"); }
    }
    const rest = text.slice(label.length).trim();
    if (!parts.length || parts.at(-1).path !== path) parts.push({ path, text: rest });
    else parts.at(-1).text += " " + rest;
  }
  return parts.filter(part => part.text);
}

// Words that say how candidates did, not what an answer needed.
const RESULT = /\b(?:candidates?|students?|learners?|responses?|answers?|answered|attempts?|errors?|mistakes?|many|most|few|some|majority|minority|common(?:ly)?|often|usually|frequently|rarely|seldom|generally|well|poorly|difficult\w*|challenging|straightforward|accessible|omitted|confused|confusion)\b/i;
const REQUIREMENT = /\b(?:accept(?:ed|able)|allowed|was considered|were considered|credit was|given credit|was required|were required|needed to|should)\b/i;
// The examiner's sentences that hold a model's quote, or null: a rating counts
// only if the examiner wrote so, and of candidates' results. What the model
// joined with "..." is found by its longest piece.
export function sentenceWith(text, quote) {
  const plain = each => each.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().replace(/[.,;]+$/, "");
  const piece = String(quote ?? "").split(/\s*(?:\.{3}|…)\s*/).map(plain).sort((a, b) => b.length - a.length)[0];
  if (!piece || piece.split(" ").length < 3) return null;
  const sentences = sentencesOf(text);
  let found;
  for (let length = 1; length <= 3 && !found; length++)
    for (let at = 0; at + length <= sentences.length && !found; at++) {
      const joined = sentences.slice(at, at + length).join(" ");
      if (plain(joined).includes(piece)) found = joined;
    }
  return found && RESULT.test(piece) && !(REQUIREMENT.test(found) && !/\b(?:candidates|students|learners|answered|well|poorly)\b/i.test(found)) ? found.slice(0, 600) : null;
}

const numbersIn = list => [...list.matchAll(/\b([A-Z]?\d{1,2})\b/g)].map(([, number]) => number);

// sections: those of one paper (whiskers/report-layout.js). Returns { found, open }:
// found [{ question, path, page, quote, measure, rating | percent, bound, option }],
// open [{ question, path, page, text }], the comments no phrase settles.
export function statedDifficulty(sections) {
  const found = [], open = [], named = new Map();
  const add = (at, quote, finding) => {
    if (!found.some(other => other.question === at.question && other.path === at.path && other.measure === finding.measure && other.option === finding.option))
      found.push({ ...at, quote: quote.slice(0, 600), ...finding });
  };
  for (const section of sections) {
    if (section.kind === "question") continue;
    for (const sentence of section.paragraphs.flatMap(sentencesOf)) {
      const list = sentence.match(/\b(?:Questions?|items?|numbers?)\s+((?:[A-Z]?\d{1,2}(?:\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s*)?)+)/);
      const levels = list ? phraseIn(sentence) : {};
      const names = Object.keys(levels);
      // One list and one verdict: a sentence that praises some and not others is left.
      if (names.length !== 1 || (sentence.match(/\bQuestions?\s+[A-Z]?\d/g) ?? []).length > 1 || /\([a-z]+\)/.test(sentence)) continue;
      for (const question of numbersIn(list[1])) named.set(question, { rating: names[0], quote: sentence, page: section.page });
    }
  }
  for (const section of sections) {
    if (section.kind !== "question") continue;
    const question = section.title.match(/\b[A-Z]?\d+/)?.[0];
    if (!question) continue;
    for (const { path, text } of byPart(section.paragraphs)) {
      const at = { question, path, page: section.page }, sentences = sentencesOf(text);
      if (UNTRIED.test(text)) { if (!path) named.delete(question); continue; }
      const answer = text.match(/\b(?:correct (?:answer|option|response|key)(?: was| is|,)?|key(?: was| is|,)?) \(?([A-E])\b/)?.[1];
      let settled = false;
      for (const sentence of sentences) for (const figure of figuresIn(sentence, answer)) {
        add(at, sentence, figure);
        if (figure.measure === "correct") { settled = true; add(at, sentence, { measure: "rating", rating: levelOfPercent(figure.percent - (figure.bound === "at_most" ? 1 : 0)) }); }
      }
      if (settled) continue;
      // The first sentence that gives a verdict; later ones usually say why. One
      // of the opposite kind after it leaves the comment open. In the comment on a
      // whole question, a sentence about a part, (b), is not its verdict.
      const verdicts = sentences.filter(sentence => path || !/\((?:[a-z]|[ivx]+)\)/.test(sentence)).map(sentence => ({ sentence, levels: Object.keys(phraseIn(sentence)) })).filter(({ levels }) => levels.length);
      const kinds = new Set(verdicts.flatMap(({ levels }) => levels));
      if (verdicts.length && !(kinds.has("easy") && kinds.has("hard"))) {
        const rating = kinds.size === 1 ? [...kinds][0] : verdicts[0].levels.length === 1 ? verdicts[0].levels[0] : "medium";
        add(at, verdicts[0].sentence, { measure: "rating", rating });
      } else if (!(named.has(question) && !path)) open.push({ ...at, text });
    }
  }
  // Named in the general comments, and not judged by its own.
  for (const [question, { rating, quote, page }] of named)
    if (!found.some(other => other.question === question && other.measure === "rating")) add({ question, path: "", page }, quote, { measure: "rating", rating });
  return { found, open };
}
