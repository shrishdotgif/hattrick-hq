/**
 * Files dropped from the computer, with folders opened up.
 *
 * `dataTransfer.files` lists a dropped folder as one "file" with no type and no readable
 * bytes, so uploading it fails with a network error. Walk each folder instead and return
 * every file inside it, with the folder path it came from ("Shoot/Day 1").
 */
export type DroppedFile = { file: File; dir: string };

// Finder and Windows leave these behind in folders; nobody means to upload them.
const JUNK = /^(\.DS_Store|Thumbs\.db|desktop\.ini|\._.*)$/i;

function readAll(reader: FileSystemDirectoryReader) {
  // readEntries hands back at most ~100 entries per call, so keep asking until it's empty.
  return new Promise<FileSystemEntry[]>((resolve, reject) => {
    const out: FileSystemEntry[] = [];
    const next = () =>
      reader.readEntries((batch) => {
        if (!batch.length) return resolve(out);
        out.push(...batch);
        next();
      }, reject);
    next();
  });
}

async function walk(entry: FileSystemEntry, dir: string, out: DroppedFile[]) {
  if (entry.isFile) {
    if (JUNK.test(entry.name)) return;
    const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
    out.push({ file, dir });
  } else if (entry.isDirectory) {
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    for (const child of await readAll((entry as FileSystemDirectoryEntry).createReader())) {
      await walk(child, path, out);
    }
  }
}

export async function droppedFiles(dt: DataTransfer): Promise<DroppedFile[]> {
  // Entries must be taken synchronously, before the drop event finishes.
  const entries = [...dt.items]
    .filter((i) => i.kind === "file")
    .map((i) => i.webkitGetAsEntry?.() ?? null);
  if (!entries.length || entries.some((e) => !e)) {
    // Older browsers: no folder support, so at least leave out anything that is a folder.
    return [...dt.files].filter((f) => f.type || f.size > 0 || /\.[^.]+$/.test(f.name)).map((file) => ({ file, dir: "" }));
  }
  const out: DroppedFile[] = [];
  for (const e of entries) await walk(e!, "", out);
  return out;
}
