// Names and columns of the record of files moved to rejected/, for the browser
// and Hosted's server (set-aside.js, tools/hosted/set-aside.mjs).
export const asideHeader = "date\tfrom\tto\tsha256\treason\n";
export const asideLog = (date) => `moved-${date.slice(0, 10)}.tsv`;
// "paper.pdf", then "paper (2).pdf".
export const asideName = (name, turn) => turn === 1 ? name : name.replace(/(\.[^.]*)?$/, (extension) => ` (${turn})${extension}`);
