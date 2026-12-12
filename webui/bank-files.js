// Every recorded file path is relative to the user's bank repository.
function pathParts(path) {
  const parts = path.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || /[\\:\u0000]/.test(part))) {
    throw new Error("Invalid bank file path.");
  }
  return parts;
}

export function bankFiles(handle, entries = []) {
  const files = new Map(entries.map(({ path, file }) => [path, file]));
  async function read(path) {
    const parts = pathParts(path);
    if (!handle) return files.get(path) ?? null;
    let directory = handle;
    try {
      for (const part of parts.slice(0, -1)) directory = await directory.getDirectoryHandle(part);
      return await (await directory.getFileHandle(parts.at(-1))).getFile();
    } catch (error) {
      if (error.name === "NotFoundError") return null;
      throw error;
    }
  }
  return {
    read,
    repositoryFile: (relativePath) => {
      pathParts(relativePath);
      return read(`repository/${relativePath}`);
    },
  };
}
