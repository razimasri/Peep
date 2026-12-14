// Recorded paths identify bytes stored in the selected bank database.
function pathParts(path) {
  const parts = path.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || /[\\:\u0000]/.test(part))) {
    throw new Error("Invalid bank file path.");
  }
  return parts;
}

export function bankFiles(handle, entries = [], database = () => null) {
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
      const result = database()?.exec(`SELECT f.media_type,c.content FROM local_file f
        JOIN file_content c ON c.file_id=f.id WHERE f.relative_path=?`, [relativePath]);
      const value = result?.[0]?.values?.[0];
      return value ? Promise.resolve(new Blob([value[1]], {type: value[0]})) : read(`repository/${relativePath}`);
    },
  };
}
