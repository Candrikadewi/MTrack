// Where CAMP Lite keeps its data: a folder (normally a OneDrive/SharePoint
// folder synced to the laptop) holding `CAMP-Lite-data/`. Three ways in:
//   * "rw": File System Access API (Edge/Chrome desktop) — read and write.
//   * "ro": a folder picked with <input webkitdirectory> — read only.
//   * "memory": sample data, nothing on disk.

export interface FileInfo {
  name: string;
  path: string;
  lastModified: number;
  size: number;
}

export interface Backend {
  kind: "rw" | "ro" | "memory";
  /** Folder name shown to the person. */
  label: string;
  list(dir: string): Promise<FileInfo[]>;
  read(path: string): Promise<Blob | null>;
  write(path: string, data: Blob | string): Promise<void>;
  remove(path: string): Promise<void>;
}

export const DATA_DIR = "CAMP-Lite-data";

// ---------------------------------------------------------------------------
// gzip (CompressionStream is in every Chromium; plain JSON otherwise)
// ---------------------------------------------------------------------------

const canGzip = typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined";

export function gzName(base: string): string {
  return canGzip ? `${base}.json.gz` : `${base}.json`;
}

export async function packJson(value: unknown, path: string): Promise<Blob> {
  const text = JSON.stringify(value);
  if (!path.endsWith(".gz")) return new Blob([text], { type: "application/json" });
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).blob();
}

export async function unpackJson<T>(blob: Blob, path: string): Promise<T> {
  if (!path.endsWith(".gz")) return JSON.parse(await blob.text()) as T;
  const stream = blob.stream().pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text()) as T;
}

// ---------------------------------------------------------------------------
// Read-write: a directory handle
// ---------------------------------------------------------------------------

type DirHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>;
  queryPermission(o: { mode: string }): Promise<PermissionState>;
  requestPermission(o: { mode: string }): Promise<PermissionState>;
};

async function dirOf(root: DirHandle, parts: string[], create: boolean): Promise<FileSystemDirectoryHandle | null> {
  let dir: FileSystemDirectoryHandle = root;
  for (const p of parts) {
    try {
      dir = await dir.getDirectoryHandle(p, { create });
    } catch {
      return null;
    }
  }
  return dir;
}

export function handleBackend(root: FileSystemDirectoryHandle): Backend {
  const r = root as DirHandle;
  return {
    kind: "rw",
    label: root.name,
    async list(dir) {
      const d = await dirOf(r, dir.split("/").filter(Boolean), false);
      if (!d) return [];
      const out: FileInfo[] = [];
      for await (const h of (d as DirHandle).values()) {
        if (h.kind !== "file") continue;
        const f = await (h as FileSystemFileHandle).getFile();
        out.push({ name: h.name, path: `${dir}/${h.name}`, lastModified: f.lastModified, size: f.size });
      }
      return out;
    },
    async read(path) {
      const parts = path.split("/");
      const d = await dirOf(r, parts.slice(0, -1), false);
      if (!d) return null;
      try {
        return await (await d.getFileHandle(parts[parts.length - 1])).getFile();
      } catch {
        return null;
      }
    },
    async write(path, data) {
      const parts = path.split("/");
      const d = await dirOf(r, parts.slice(0, -1), true);
      if (!d) throw new Error(`Folder ${parts.slice(0, -1).join("/")} tidak bisa dibuat`);
      const fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
      const w = await fh.createWritable();
      await w.write(data);
      await w.close();
    },
    async remove(path) {
      const parts = path.split("/");
      const d = await dirOf(r, parts.slice(0, -1), false);
      try {
        await d?.removeEntry(parts[parts.length - 1]);
      } catch {
        // already gone
      }
    },
  };
}

export function hasDirectoryPicker(): boolean {
  let framed = false;
  try {
    framed = window.self !== window.top;
  } catch {
    framed = true;
  }
  return !framed && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === "function";
}

export async function pickDirectory(): Promise<FileSystemDirectoryHandle> {
  const picker = (window as unknown as { showDirectoryPicker: (o: object) => Promise<FileSystemDirectoryHandle> })
    .showDirectoryPicker;
  return picker({ id: "camp-data", mode: "readwrite" });
}

export async function ensurePermission(handle: FileSystemDirectoryHandle, ask: boolean): Promise<boolean> {
  const h = handle as DirHandle;
  if ((await h.queryPermission({ mode: "readwrite" })) === "granted") return true;
  if (!ask) return false;
  return (await h.requestPermission({ mode: "readwrite" })) === "granted";
}

// ---------------------------------------------------------------------------
// The picked folder handle is remembered in IndexedDB.
// ---------------------------------------------------------------------------

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("camp-lite", 3);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function rememberHandle(handle: FileSystemDirectoryHandle | null): Promise<void> {
  try {
    const db = await idb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      if (handle) tx.objectStore("kv").put(handle, "dir");
      else tx.objectStore("kv").delete("dir");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // private mode etc.
  }
}

export async function rememberedHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await idb();
    return await new Promise((resolve) => {
      const req = db.transaction("kv").objectStore("kv").get("dir");
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Read-only: files from <input webkitdirectory>
// ---------------------------------------------------------------------------

export function fileListBackend(files: FileList | File[]): Backend {
  const byPath = new Map<string, File>();
  let label = "folder";
  for (const f of Array.from(files)) {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    const parts = rel.split("/");
    if (parts.length > 1) label = parts[0];
    // Paths are kept relative to the folder that holds CAMP-Lite-data, so
    // picking either "CAMP Data" or "CAMP-Lite-data" itself works.
    const i = parts.indexOf(DATA_DIR);
    const path = i >= 0 ? parts.slice(i).join("/") : parts.slice(1).join("/");
    byPath.set(path, f);
  }
  return {
    kind: "ro",
    label,
    async list(dir) {
      const prefix = `${dir}/`;
      return [...byPath.entries()]
        .filter(([p]) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/"))
        .map(([p, f]) => ({ name: p.slice(prefix.length), path: p, lastModified: f.lastModified, size: f.size }));
    },
    async read(path) {
      return byPath.get(path) ?? null;
    },
    async write() {
      throw new Error("Mode lihat saja");
    },
    async remove() {
      throw new Error("Mode lihat saja");
    },
  };
}

// ---------------------------------------------------------------------------
// Memory (sample data)
// ---------------------------------------------------------------------------

export function memoryBackend(label = "Data contoh"): Backend {
  const files = new Map<string, { blob: Blob; at: number }>();
  return {
    kind: "memory",
    label,
    async list(dir) {
      const prefix = `${dir}/`;
      return [...files.entries()]
        .filter(([p]) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/"))
        .map(([p, f]) => ({ name: p.slice(prefix.length), path: p, lastModified: f.at, size: f.blob.size }));
    },
    async read(path) {
      return files.get(path)?.blob ?? null;
    },
    async write(path, data) {
      files.set(path, { blob: typeof data === "string" ? new Blob([data]) : data, at: Date.now() });
    },
    async remove(path) {
      files.delete(path);
    },
  };
}
