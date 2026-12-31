// The question papers one mark scheme answers. Most answer the paper of their
// own identity. An IB scheme printed "HL and SL" (BP2) answers the HL and the
// SL paper of its series, zone and language (HP2, SP2), which are stored apart;
// it is attached to both once both are in the library.
// paper: [board, code, year, series, component, variant, language?].
export function levelPapers(paper) {
  const [board, , , , component] = paper ?? [];
  return board === "IB" && /^BP\d/.test(component ?? "")
    ? ["H", "S"].map((level) => paper.with(4, level + component.slice(1))) : [];
}

// held(paper): whether the library has it. A paper stored under the scheme's
// own identity comes first.
export function hasPapers(paper, held) {
  const both = levelPapers(paper);
  return held(paper) || (both.length > 0 && both.every(held));
}
