import { element } from "./ui.js";

const note = text => element("p", text, "muted");
const number = n => n.toLocaleString();
const points = n => (n * 100).toLocaleString(undefined, { maximumFractionDigits: 1 }) + " pp";
const session = date => date ? `${["", "Feb/Mar", "May/Jun", "Oct/Nov"][date % 10]} ${Math.floor(date / 10)}` : "—";

function chooser(label, options, render) {
  const box = element("div"), field = element("label", label + " "), choose = element("select"), output = element("div");
  options.forEach((text, index) => choose.add(new Option(text, index)));
  choose.onchange = () => output.replaceChildren(...render(Number(choose.value)));
  field.append(choose);
  box.append(field, output);
  choose.onchange();
  return box;
}

export function historyView(history, { share, table }) {
  const view = element("div");
  const { topics, years, editions, tagged, sampled, papers } = history;
  const count = (n, base) => `${number(n)} (${share(n, base)})`;
  function section(title, draw) {
    const details = element("details");
    details.append(element("summary", title));
    // Only build the larger tables when someone opens them.
    if (!view.childElementCount) { details.open = true; draw(details); }
    else details.addEventListener("toggle", () => draw(details), { once: true });
    view.append(details);
  }

  section("Topic trends", box => {
    box.append(note("Shares here are among matching questions with main topics. Compare similar papers: a change in tagging or in the mix of papers can change the shares."));
    const [now, before] = years.filter(year => year.tagged);
    if (before) {
      const changes = topics.map(({ name }) => {
        const a = before.counts[name] ?? 0, b = now.counts[name] ?? 0;
        return { name, a, b, difference: b / now.tagged - a / before.tagged };
      }).filter(row => row.a || row.b).sort((a, b) => b.difference - a.difference);
      box.append(note("Latest two years with topic tags, from largest rise to largest fall. Change is in percentage points (pp)."),
        table(["Topic", `${before.year} · ${number(before.tagged)} tagged`, `${now.year} · ${number(now.tagged)} tagged`, "Change"],
          changes.map(({ name, a, b, difference }) => [name, count(a, before.tagged), count(b, now.tagged),
            (difference > 0 ? "+" : "") + points(difference)])));
    } else box.append(note("A comparison needs at least two years with topic tags."));
    if (now) box.append(chooser("Year by year", topics.map(t => t.name), index => [
      table(["Year", "Papers", "Questions", "Tagged", "On this topic", "Share of tagged"], years.map(row => {
        const n = row.counts[topics[index].name] ?? 0;
        return [String(row.year), number(row.papers), number(row.count), count(row.tagged, row.count), number(n), share(n, row.tagged)];
      })),
    ]));
    if (history.noYear) box.append(note(`Excluded from trends: ${number(history.noYear)} questions without a known year.`));
  });

  section("Topics assessed together", box => {
    if (!history.pairs.length) { box.append(note("No matching question has two or more main topics.")); return; }
    box.append(note(`${number(history.together)} of ${number(tagged)} tagged questions have more than one main topic. Each pair counts once per question, even across different parts.` +
      (history.pairCount > history.pairs.length ? ` Showing the 100 most frequent of ${number(history.pairCount)} pairs.` : "")),
    table(["Topics on the same question", "Questions", "Share of tagged"],
      history.pairs.map(({ a, b, count }) => [b + " + " + a, number(count), share(count, tagged)])));
  });

  section("Papers since last appearance", box => {
    box.append(note("Counts only matching papers in strictly later dated sessions. Variants in the same session are tied. Untagged papers count as elapsed papers, not as evidence that a topic was absent."));
    if (history.undated || history.noPaper) box.append(note(
      `${number(history.undated)} papers with unknown dates and ${number(history.noPaper)} questions without a paper cannot be ordered. A dash means the topic has an undated appearance.`));
    if (!topics.length) { box.append(note("No tagged topics to compare.")); return; }
    box.append(table(["Topic", "Latest dated session", "Later papers", "Papers with topic"],
      [...topics].sort((a, b) => (b.since ?? -1) - (a.since ?? -1)).map(t =>
        [t.name, session(t.last), t.since == null ? "—" : number(t.since), number(t.papers)])));
  });

  section("Syllabus coverage gaps", box => {
    if (!editions.length) { box.append(note("No saved topic list found for the editions represented here.")); return; }
    box.append(note("Fewest matching questions first. Counts use tags for this edition only, including proposals. Zero means no matching main tag, not proof that a topic was never assessed."),
      chooser("Edition", editions.map(e => e.label), index => {
        const rows = editions[index].topics;
        return [note(`${number(rows.filter(t => !t.count).length)} of ${number(rows.length)} topics have no matches.`),
          table(["Topic", "Questions", "With approved tag"], rows.map(t => [t.name, number(t.count), number(t.approved)]))];
      }));
  });

  section("Variation between papers", box => {
    box.append(note(`${number(sampled)} of ${number(papers)} papers have at least one matching question with a main topic. Each of these papers has equal weight, even if only one question is tagged.`));
    if (!sampled) return;
    box.append(note("Shares use tagged questions within each paper. A topic not observed in a tagged paper counts as zero there. Sample standard deviation (SD) measures spread in percentage points, not certainty about future exams."),
      table(["Topic", "Papers with topic", "Mean share", "Range", "Sample SD"], topics.map(t =>
        [t.name, count(t.papers, sampled), share(t.mean, 1), `${share(t.min, 1)} – ${share(t.max, 1)}`, t.deviation == null ? "—" : points(t.deviation)])));
  });
  return view;
}
