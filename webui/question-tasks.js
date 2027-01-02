// Candidate instructions, not the subject of an illustration or the type of
// the paper. A single question can contain several tasks with separate marks.
export const TASKS = {
  plot: "Plot or draw a graph",
  graph: "Read or interpret a graph",
  draw: "Draw a diagram",
  plan: "Plan an investigation",
  table: "Construct or complete a table",
  calculate: "Calculate a value",
  explain: "Explain or justify",
};

const rules = {
  plot: /\b(?:plot\b(?!\s+of\b)|(?:draw|sketch|construct|complete)\b[^.!?;]{0,68}\b(?:graph|line of best fit|curve of best fit|best[- ]fit (?:line|curve)|bar chart|histogram|scatter (?:diagram|plot)|axes)\b)/i,
  graph: /\b(?:(?:use|using|from|read|interpret|describe|analyse|explain|estimate|determine)\b(?:[^.!?;]|\.(?=\d)){0,65}\b(?:graph|curve|chart|histogram)\b|(?:gradient|intercept) of (?:the |your )?(?:line|graph|curve)\b)/i,
  draw: /\b(?:draw|sketch|complete)\b[^.!?;]{0,65}\b(?:diagram|drawing|apparatus|circuit|ray|rays|image|structure|arrangement|field lines|cross.section|outline|shape|pattern|symbol|model|view|arrows?)\b/i,
  plan: /\b(?:(?:plan|design|devise|outline|describe)\s+(?:(?:a|an|the|your|suitable|simple|laboratory|controlled|practical|further|fair|scientific)\s+)*(?:experiment|investigation|experimental (?:method|procedure))\b|(?:write|produce|give)\s+(?:a |your )?(?:detailed )?plan\s+(?:for|to)\b|describe how (?:you|a student) (?:would|could) investigate\b)/i,
  table: /\b(?:draw|design|construct|complete|prepare)\b[^.!?;]{0,32}\btable\b/i,
  calculate: /\b(?:calculate|work out|show your working)\b/i,
  explain: /\b(?:explain|justify|give (?:a |one |two )?reasons? for)\b/i,
};

export function tasksOf(detail, paths = []) {
  const tasks = [];
  function visit(parts) {
    for (const part of parts ?? []) {
      visit(part.parts);
      if (part.choices?.length || paths.length && !paths.some(path => part.path === path || part.path.startsWith(path + "/"))) continue;
      const text = (part.blocks ?? []).filter(block => block.kind === "text").map(block =>
        (block.runs ?? []).map(run => run.text ?? " ").join("")).join(" ").replace(/\s+/g, " ");
      const sentences = text.split(/(?<=[.!?;])\s+/);
      for (const [type, pattern] of Object.entries(rules)) {
        const evidence = sentences.find(sentence => {
          const match = pattern.exec(sentence);
          if (!match || /\b(?:may|can|could|might|need not|do not|optional(?:ly)?)\s+(?:also\s+)?$/i.test(sentence.slice(0, match.index))) return false;
          if (type === "draw" && /\b(?:graph|scatter diagram|table|line of best fit)\b/i.test(match[0])) return false;
          return true;
        });
        if (evidence) tasks.push({ type, path: part.path, marks: part.marks, evidence });
      }
    }
  }
  visit(detail?.parts);
  return tasks;
}

export function taskLabel({ type, path, marks }) {
  return [path && path.split("/").map(p => "(" + p + ")").join(""), TASKS[type],
    marks != null && (marks + (marks === 1 ? " mark" : " marks"))].filter(Boolean).join(" · ");
}
