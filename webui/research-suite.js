// Premade analyses over one immutable Statistics result. No library access,
// network requests or model judgement. Each result carries its own denominator.
import { TASKS } from "./question-tasks.js";

const number = n => n.toLocaleString("en", { maximumFractionDigits: 2 });
const ratio = (n, d) => d ? `${number(n)} / ${number(d)} (${number(100 * n / d)}%)` : "—";
const pp = value => (value > 0 ? "+" : "") + number(value * 100) + " pp";
const unavailable = reason => ({ reason });
const result = (summary, method, headers, rows) => ({ summary, method, headers, rows });
const strongest = rows => rows.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 8);
const named = s => s.topics.filter(t => t.name !== "Untagged");

// Two-sided exact McNemar test: conditional on the discordant count, each
// direction has probability 1/2 under the null. Sum in log space for large n.
function pairedProbability(a, b) {
  const n = a + b;
  let term = -n * Math.LN2, sum = term;
  for (let k = 1; k <= Math.min(a, b); k++) {
    term += Math.log((n - k + 1) / k);
    sum = term + Math.log1p(Math.exp(sum - term));
  }
  return Math.min(1, 2 * Math.exp(sum));
}

export const studies = [
  {
    title: "How reliable is this sample?",
    run: s => result(`${ratio(s.tagged, s.total)} questions have recognised topics.`,
      "Check the scope and tag coverage before comparing papers. Approval here means at least one approved tag for each main topic.",
      ["Evidence", "Coverage"], [
        ["Main topics identified", ratio(s.tagged, s.total)], ["All main topics approved", ratio(s.approved, s.total)],
        ["Papers with topic evidence", ratio(s.history.sampled, s.papers)], ["Marks known", ratio(s.total - s.unknown, s.total)],
        ["Marks inferred from paper totals", ratio(s.inferred, s.total)], ["No linked paper", number(s.history.noPaper)],
      ]),
  },
  {
    title: "Which topics appear most consistently?",
    run(s) {
      const { sampled, topics } = s.history;
      if (sampled < 2) return unavailable("Choose at least two papers with tagged questions.");
      const top = [...topics].filter(t => t.papers).sort((a, b) => b.papers - a.papers || a.deviation - b.deviation).slice(0, 8);
      return result(`${top[0].name} appears on ${ratio(top[0].papers, sampled)} tagged papers.`,
        "Each paper has equal weight. Mean and standard deviation describe a topic’s share of tagged questions within papers, including zeros. This is not a prediction.",
        ["Topic", "Papers", "Mean share", "Spread (SD)"], top.map(t => [t.name, ratio(t.papers, sampled), number(t.mean * 100) + "%", number(t.deviation * 100) + " pp"]));
    },
  },
  {
    title: "Which topics carry more marks than their frequency suggests?",
    run(s) {
      if (!s.marks || !s.tagged) return unavailable("This needs both known marks and topic tags.");
      const top = strongest(named(s).map(t => ({ ...t, delta: t.marks / s.marks - t.count / s.total })));
      return result(`Largest difference: ${top[0].name} (${pp(top[0].delta)}).`,
        "Mark share minus question share, in percentage points (pp). Shared marks are split, but a question can count under several main topics. Missing marks can distort this comparison.",
        ["Topic", "Questions", "Known marks", "Difference"], top.map(t => [t.name, ratio(t.count, s.total), ratio(t.marks, s.marks), pp(t.delta)]));
    },
  },
  {
    title: "Do multiple-choice and written papers emphasise different topics?",
    run(s) {
      const mcq = s.types.find(t => t.name === "Multiple choice")?.count, written = s.total - mcq;
      if (!mcq || !written || !s.tagged) return unavailable("Include both multiple-choice and written questions with topic evidence.");
      const top = strongest(named(s).map(t => ({ ...t, delta: t.choices / mcq - (t.count - t.choices) / written })));
      return result(`Largest contrast: ${top[0].name} (${pp(top[0].delta)}).`,
        "Share among all multiple-choice questions minus share among all written questions. Check unequal tagging and syllabus mix before interpreting the difference.",
        ["Topic", "Multiple choice", "Written", "Difference"], top.map(t => [t.name, ratio(t.choices, mcq), ratio(t.count - t.choices, written), pp(t.delta)]));
    },
  },
  {
    title: "What changed between the latest two years?",
    run(s) {
      const [later, earlier] = s.history.years.filter(year => year.tagged);
      if (!earlier) return unavailable("Include at least two exam years with main topic tags.");
      const top = strongest(s.history.topics.map(({ name }) => {
        const a = earlier.counts[name] ?? 0, b = later.counts[name] ?? 0;
        return { name, a, b, delta: b / later.tagged - a / earlier.tagged };
      }).filter(t => t.a || t.b));
      return result(`${earlier.year} to ${later.year}: largest shift in ${top[0].name} (${pp(top[0].delta)}).`,
        `Among tagged questions only. Coverage: ${ratio(earlier.tagged, earlier.count)} then ${ratio(later.tagged, later.count)}. Check comparable components, syllabus editions and completed sessions.`,
        ["Topic", String(earlier.year), String(later.year), "Change"], top.map(t => [t.name, ratio(t.a, earlier.tagged), ratio(t.b, later.tagged), pp(t.delta)]));
    },
  },
  {
    title: "Which topics occur together more often than expected?",
    run(s) {
      const { topics, pairs, tagged, pairCount } = s.history;
      if (!pairs.length) return unavailable("No question has two recorded main topics. This may reflect how tags were assigned.");
      const counts = new Map(topics.map(t => [t.name, t.count]));
      const top = pairs.map(pair => ({ ...pair, expected: counts.get(pair.a) * counts.get(pair.b) / tagged }))
        .sort((a, b) => (b.count - b.expected) - (a.count - a.expected)).slice(0, 8);
      return result(`${number(pairCount)} distinct topic pairs in ${number(tagged)} tagged questions.`,
        "Ranked by observed minus expected among the 100 most frequent pairs at most. Expected = count A × count B / tagged questions under independence. Lift above 1 means more joint appearances, not causation. Sparse pairs are unstable.",
        ["Topics", "Together", "Expected", "Lift"], top.map(t => [t.a + " + " + t.b, t.count, number(t.expected), number(t.count / t.expected) + "×"]));
    },
  },
  {
    title: "Where are the syllabus coverage gaps?",
    run(s) {
      const editions = s.history.editions;
      if (!editions.length) return unavailable("No syllabus topic list is linked to this selection.");
      const gaps = editions.map(e => ({ label: e.label, total: e.topics.length, missing: e.topics.filter(t => !t.count) }))
        .sort((a, b) => b.missing.length - a.missing.length);
      return result(`${number(gaps.reduce((sum, e) => sum + e.missing.length, 0))} topic entries have no matching main tag across ${number(editions.length)} editions.`,
        "Per edition, not unique across editions. A missing tag does not prove that a topic was never assessed. Open History & gaps for the full list.",
        ["Edition", "Without matches", "Examples (up to 3)"], gaps.slice(0, 8).map(e => [e.label, ratio(e.missing.length, e.total), e.missing.slice(0, 3).map(t => t.name).join("; ") || "None"]));
    },
  },
  {
    title: "What practical tasks recur on these papers?", deep: true,
    run({ demand }) {
      const t = demand.tasks;
      if (!t?.readable) return unavailable("Select written questions with readable instructions.");
      const p = t.papers;
      return result(`Seven-mark planning tasks: ${ratio(t.counts.plan7 ?? 0, t.readable)} readable written questions.`,
        `English instruction clues only. ${number(t.written - t.readable)} written questions without readable instructions excluded. Each task counts once per question and paper. Seven marks must belong to the planning part itself, not another part.`,
        ["Task", "Written questions", "Papers"], Object.entries({ ...TASKS, plan7: "Planning · exactly 7 marks" }).map(([key, name]) =>
          [name, ratio(t.counts[key] ?? 0, t.readable), ratio(p.counts[key] ?? 0, p.total)]));
    },
  },
  {
    title: "Is plotting more common than drawing?", deep: true,
    run({ demand }) {
      const p = demand.tasks?.papers;
      if (!p?.total) return unavailable("No linked papers with readable written questions.");
      const a = (p.counts.plot ?? 0) - p.both, b = (p.counts.draw ?? 0) - p.both;
      const probability = pairedProbability(a, b);
      const test = p.total < 2 || !a && !b ? "No paired test: need two or more papers and at least one paper with only one task."
        : "Exact two-sided McNemar test: " + (probability < .001 ? "p < 0.001." : "p = " + probability.toFixed(3) + ".") +
          (a + b < 6 ? " Too few papers differ to distinguish the rates at the 5% level." : "");
      return result(`${a} plotting only, ${b} drawing only. ${test}`,
        "Tests equal frequency using papers with just one of the two tasks. Assumes independent papers; related variants and incomplete selections can invalidate that assumption. Use comparable complete papers. English task detection is approximate.",
        ["Task combination", "Papers"], [["Plotting only", a], ["Drawing only", b], ["Both", p.both], ["Neither identified", p.total - a - b - p.both]].map(([name, n]) => [name, ratio(n, p.total)]));
    },
  },
  {
    title: "Which topics did examiners rate hardest?", deep: true,
    run({ demand }) {
      const ranked = demand.topics.filter(t => t.name !== "Untagged").map(t => ({ ...t, n: Object.values(t.reported).reduce((a, b) => a + b, 0) }))
        .filter(t => t.n).sort((a, b) => b.reported.Hard / b.n - a.reported.Hard / a.n || b.n - a.n);
      if (!ranked.length) return unavailable("No topics with examiner-based ratings. Use Examiner reports → Tag questions by difficulty, then reopen Statistics.");
      const comparable = ranked.filter(t => t.n >= 5);
      const enough = comparable.length > 1;
      const rows = enough ? comparable : ranked.sort((a, b) => b.n - a.n);
      return result(enough ? `Highest observed hard share: ${rows[0].name} · ${ratio(rows[0].reported.Hard, rows[0].n)}.`
        : "Not enough evidence to rank topics. Showing report coverage instead.",
        "Rank only when at least two topics have five or more fully examiner-based ratings each. This is a display threshold, not proof of reliability. Reports can be selective. Teacher ratings and estimates are excluded.",
        ["Topic", "Rated hard", "Report coverage"], rows.slice(0, 8).map(t => [t.name, ratio(t.reported.Hard, t.n), ratio(t.n, t.count)]));
    },
  },
  {
    title: "Which wrong options attracted candidates?", deep: true,
    run({ demand: { choices } }) {
      const letters = Object.entries(choices.letters).map(([key, row]) => ({ key, count: row.count, mean: row.sum / row.count })).sort((a, b) => b.mean - a.mean);
      if (!letters.length) return unavailable("No exact reported wrong-option percentages with a matching answer key.");
      return result(`${ratio(choices.wrong, choices.total)} multiple-choice questions have usable wrong-option evidence.`,
        "Mean of published figures, not weighted by candidate numbers. Proposed key links may be included. Missing figures are not zero. An option letter alone is not evidence of a misconception.",
        ["Wrong option", "Published figures", "Mean choosing it"], letters.map(t => [t.key, t.count, number(t.mean) + "%"]));
    },
  },
];

export function runStudies(stats, chosen, limit) {
  return chosen.map(study => {
    const outcome = study.deep && !stats.demand
      ? unavailable(stats.total > limit ? `Narrow the selection to ${number(limit)} questions or fewer to read instructions and reports.` : "Detailed evidence was not loaded. Retry this analysis.")
      : study.run(stats);
    return { title: study.title, ...outcome };
  });
}
