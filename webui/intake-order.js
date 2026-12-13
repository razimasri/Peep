// Path years are scheduling hints only; Python still verifies printed identity.
export function intakeYear(entry) {
  const verified = Number(entry.classification?.paper?.[2]);
  if (verified > 0) return verified;
  const path = entry.path ?? entry.file?.name ?? '';
  const name = path.split(/[\\/]/).at(-1);
  const code = name.match(/^\d{4}_[smwy](\d{2})_/i);
  if (code) return 2000 + Number(code[1]);
  return Math.max(0, ...[...path.matchAll(/(?:^|\D)((?:19|20)\d{2})(?=\D|$)/g)].map(match => Number(match[1])));
}

export function newestFirst(a, b) {
  return intakeYear(b) - intakeYear(a) || (a.path ?? a.file?.name ?? '').localeCompare(b.path ?? b.file?.name ?? '');
}
