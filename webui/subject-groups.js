// Subject groups: another way to arrange a library's syllabuses, by the groups
// each programme itself uses. A syllabus can stand in two groups. In the IB
// Diploma the groups are part of the qualification; Cambridge's belong to its
// optional group awards (ICE for IGCSE, AICE for AS & A Level), so they arrange
// syllabuses here and restrict nothing.
//
// listed: Cambridge Guide to Making Entries, June 2026, sections 4.1.4 and 4.2.4
//   (https://www.cambridgeinternational.org/Images/724211-guide-to-making-entries.pdf).
// placed: Peep's own placing of codes that guide does not list (withdrawn, 9-1,
//   US and O Level syllabuses, and Statistics 0479, which its ICE web page adds
//   from 2027), with the listed subject they match or else by their subject area.
const upper = {
  names: { 1: "Languages", 2: "Humanities and social sciences", 3: "Sciences", 4: "Mathematics", 5: "Professional and creative" },
  listed: {
    "1": `0472 0499 0500 0502 0509 0510 0511 0520 0523 0525 0530 0535 0538 0539 0544 0546 0547 0549 0695 0696`,
    "2": `0408 0448 0455 0460 0470 0474 0475 0480 0488 0490 0493 0495`,
    "2 3": `0680`,
    "2 5": `0457`,
    "3": `0600 0610 0620 0625 0652 0653 0654 0697`,
    "4": `0580 0606 0607`,
    "5": `0400 0410 0411 0413 0417 0445 0450 0452 0454 0471 0478 0648`,
  },
  placed: {
    "1": `0262 0465 0501 0504 0505 0508 0513 0518 0524 0531 0548 0698 0716 0772 0990 0991 0993 1123 3015 3180 3204 3205
      3216 3226 3247 3248 7156 7159 7160 7164 7180 7184`,
    "2": `0266 0409 0449 0453 0976 0977 0987 0992 2010 2035 2048 2055 2058 2059 2068 2147 2217 2251 2281 7094`,
    "2 3": `5014`,
    "2 5": `2069`,
    "3": `0970 0971 0972 0973 5038 5054 5070 5090 5129 5180`,
    "4": `0444 0581 0980 4024 4037`,
    "4 5": `0479 4040`,
    "5": `0264 0265 0446 0715 0774 0978 0979 0983 0984 0985 0986 0989 0994 0995 2210 5016 6043 6065 6090 6130 7048 7081
      7096 7100 7115 7707`,
  },
};
const advanced = {
  names: { 0: "Core: Global Perspectives", 1: "Mathematics and sciences", 2: "Languages", 3: "Arts and humanities", 4: "Interdisciplinary subjects" },
  listed: {
    "0 4": `9239`,
    "1": `9231 9618 9626 9693 9700 9701 9702 9705 9709`,
    "1 3": `8291 8386 9990`,
    "2": `8022 8027 8028 8238 8679 8682 8683 8684 8686 9093 9717 9718`,
    "2 3": `8695 9844 9868 9897 9898`,
    "3": `9084 9274 9395 9479 9481 9482 9483 9484 9489 9607 9609 9695 9696 9699 9706 9708`,
    "4": `8021 9694`,
  },
  placed: {
    "1": `8780 9608`,
    "1 3": `9396`,
    "2": `8281 8665 8680 8681 8685 8687 8688 8689 8690 8693 8779 9676 9679 9680 9686 9687 9689 9690 9715 9716 9719 9865`,
    "2 3": `9866`,
    "3": `8024 8041 8053 8058 8663 8670 8672 8673 8675 9011 9013 9014 9487 9488 9631 9981 9982`,
    "4": `8001 8004 8987`,
  },
};
const diploma = { 1: "Studies in language and literature", 2: "Language acquisition", 3: "Individuals and societies", 4: "Sciences", 5: "Mathematics", 6: "The arts" };
// IB subjects by the start of their English name; languages follow from their course.
const ibSubjects = [
  [[1, 6], /^literature and performance/], [[1], / A1?(?::|$)/i], [[2], / (?:A2|B|ab initio)(?: |\(|$)|^(?:latin|classical greek)$/i],
  [[3, 4], /^environmental systems/], [[4], /^(?:biology|chemistry|physics|computer science|design technology|sports)/],
  [[5], /^(?:further )?mathematic/], [[6], /^(?:visual arts|music|film|theatre|dance)/],
  [[3], /^(?:business|digital society|economics|geography|global politics|history|information technology|philosophy|psychology|social and cultural|world religions)/],
];

const index = ({ listed, placed }) => new Map([placed, listed].flatMap((table) => Object.entries(table).flatMap(([groups, codes]) =>
  codes.split(/\s+/).map((code) => [code, groups.split(" ").map(Number)]))));
const cambridge = new Map([[upper, index(upper)], [advanced, index(advanced)]]);

// The groups of a syllabus as [{ order, name }]; empty when Peep knows none.
export function subjectGroups(board, code, title) {
  if (/^IB\b/.test(board ?? "")) {
    const found = ibSubjects.find(([, pattern]) => pattern.test((title ?? "").toLowerCase().replace(/ a(1?)(:|$)/, " A$1$2")))?.[0] ?? [];
    return found.map((order) => ({ order, name: `Group ${order} · ${diploma[order]}` }));
  }
  if (!/^Cambridge\b/.test(board ?? "")) return [];
  for (const [scheme, codes] of cambridge) if (codes.has(code))
    return codes.get(code).map((order) => ({ order, name: order ? `Group ${order} · ${scheme.names[order]}` : scheme.names[order] }));
  return [];
}
