// Set the preview's base font without changing the rest of the interface.
export function setPreviewFont(content, selection, observed) {
  const family = selection === 'auto' ? observed : selection;
  if (family) content.dataset.previewFont = family;
  else delete content.dataset.previewFont;
}
