// Explicit marking-rule grammar from scheme_semantics.py at 1ba451e.
const numbers = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
};
export function semanticRules(entry, legend = {}) {
  if (entry.rules.kind === "choice")
    return {
      version: 1,
      rules: [{ kind: "correct_choice", choice: entry.rules.correct_choice }],
      interpretation: "complete",
    };
  const text = entry.answer_text + "\n" + (entry.guidance_text ?? ""),
    rules = [],
    allocation = entry.rules.allocation_text ?? "";
  const codes = [
    ...allocation.matchAll(
      /(?<![A-Za-z0-9])(\()?([ABCM])(\d+)(\))?(?![A-Za-z0-9])/g,
    ),
  ];
  if (
    codes.length &&
    codes.every((match) => Boolean(match[1]) === Boolean(match[4]))
  )
    rules.push({
      kind: "marking_codes",
      codes: codes.map((match) => ({
        code: match[2],
        marks: Number(match[3]),
        role: legend[match[2]]?.role ?? "unknown",
        legend_source: legend[match[2]]?.source ?? null,
        parenthesized: Boolean(match[1]),
        source_text: match[0],
      })),
      source_text: allocation,
      combination: "unresolved",
    });
  for (const printed of entry.rules.printed_allocations ?? [])
    if (printed.is_cap)
      rules.push({
        kind: "group_cap",
        maximum: printed.marks,
        evidence: { line_id: printed.line_id },
      });
  for (const match of text.matchAll(
    /\b(?:any\s+)?(one|two|three|four|five|six|seven|eight|\d+)(?:\s+(?:advantage|disadvantage))?\s+(?:from|of the following)\s*:?/gi,
  )) {
    rules.push({
      kind: "select_up_to",
      count: numbers[match[1].toLowerCase()] ?? Number(match[1]),
      source_text: match[0],
    });
  }
  for (const match of text.matchAll(
    /(?:all\s+)?(\d+)(?:\s*[/–-]\s*(\d+))?\s+correct\s*=\s*(\d+)\s+marks?/gi,
  )) {
    rules.push({
      kind: "count_to_marks",
      correct: [Number(match[1]), Number(match[2] ?? match[1])],
      marks: Number(match[3]),
      source_text: match[0],
    });
  }
  for (const match of text.matchAll(
    /\bdependent on (?:answer to\s*)?((?:\([a-zivx]+\)\s*)+)/gi,
  )) {
    rules.push({
      kind: "dependency_reference",
      label:
        entry.printed_label.match(/^\d+/)[0] + match[1].replace(/\s+/g, ""),
      condition: "unresolved",
      source_text: match[0],
    });
  }
  for (const match of text.matchAll(
    /\b(?:NO\s+ecf|ecf|error carried forward)\b/gi,
  ))
    rules.push({
      kind: match[0].toLowerCase().startsWith("no")
        ? "no_error_carried_forward"
        : "error_carried_forward",
      scope: "source_phrase",
      source_text: match[0],
    });
  const combination = text.match(/^\s*(\d+)\s+AND\s+(\d+)\s*;?\s*$/);
  if (combination)
    rules.push({
      kind: "required_combination",
      responses: [combination[1], combination[2]],
      source_text: combination[0].trim(),
    });
  for (const match of text.matchAll(
    /±\s*(\d+(?:\.\d+)?)\s*(°|mm|cm|m|s)(?![A-Za-z])/g,
  ))
    rules.push({
      kind: "numeric_tolerance",
      absolute: Number(match[1]),
      unit: match[2] === "°" ? "degree" : match[2],
      source_text: match[0],
    });
  const guidance = entry.guidance_text ?? "";
  if (/^\s*OR\s*$/m.test(guidance))
    rules.push({
      kind: "alternative_methods",
      branches: guidance.split(/^\s*OR\s*$/m).map((value) => value.trim()),
      maximum: entry.maximum_marks,
      independent_awards: false,
    });
  const planning = text.match(
    /one mark from each section and any (\w+) others/i,
  );
  if (planning && numbers[planning[1].toLowerCase()] !== undefined)
    rules.push({
      kind: "required_sections",
      minimum_per_section: 1,
      additional_marks: numbers[planning[1].toLowerCase()],
      source_text: planning[0],
      section_membership: "unresolved",
    });
  return {
    version: 1,
    rules,
    interpretation: rules.length ? "partial" : "unresolved",
  };
}
export function markingCodeLegend(evidence) {
  const descriptions = {
      A: ["final_answer", /Final answer marks/i],
      B: ["independent", /Independent marks/i],
      C: ["compensatory", /Compensatory marks/i],
      M: ["method", /Method marks/i],
    },
    result = {};
  for (let page = 0; page < evidence.length; page++) {
    const lines = Object.entries(evidence[page].lines);
    for (const [code, [role, pattern]] of Object.entries(descriptions)) {
      const heading = lines.find(([, line]) =>
        new RegExp("^" + code + "\\s+marks$", "i").test(line.text.trim()),
      );
      const description = lines.find(([, line]) => pattern.test(line.text));
      if (heading && description)
        result[code] = {
          role,
          source: { page_index: page, line_ids: [heading[0], description[0]] },
        };
    }
  }
  return result;
}
