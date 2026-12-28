// Within a year, the later series is newer: October/November, then May/June,
// then February/March. Codes as stored (Cambridge letters, IB months); others,
// such as specimens (y), come after them.
const seriesRanks = { w: 3, nov: 3, s: 2, may: 2, m: 1 };
export const seriesRank = (code) => seriesRanks[code] ?? 0;
