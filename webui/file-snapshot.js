// A browser File is a snapshot of disk state and can become unreadable while
// a sync client updates it. Reacquire the File before retrying the read.
export async function readFileSnapshot(getFile, description, { bytes = false } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const file = await getFile();
      if (!file) return null;
      const data = await file.arrayBuffer();
      return bytes ? data : new Blob([data], { type: file.type });
    } catch (error) {
      if (!['NotReadableError', 'InvalidStateError'].includes(error.name)) throw error;
      if (attempt === 2) throw new Error(`Could not read ${description} because its disk state changed. Let the folder finish syncing and retry.`, { cause: error });
      await new Promise(resolve => setTimeout(resolve, 150 * (attempt + 1)));
    }
  }
}
