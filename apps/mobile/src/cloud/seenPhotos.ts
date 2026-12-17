/**
 * #1080 PR-2 (docs/specs/86 §3а): a photo of another device, once seen, is kept on this phone — `Paths.cache/seen/<user>/<file>.jpg`
 * (audit G-photo-path §5, variant А). The next time it is shown from that file: no signed address, no network (rule 6),
 * no reload every 13 minutes. A picture after `uploaded` never changes (the bucket's policy does not let it be replaced),
 * so a file by the photo's id is safe to keep.
 * - Per person: another person on this phone never sees what the first one saw; sign-out wipes the whole folder
 *   (cloud/auth.tsx signOut → forgetSeenPhotos) — a client's house does not stay on the phone after it.
 * - At most SEEN_MAX_BYTES: the oldest files go first.
 * - A download that failed leaves no half file; it is tried again at the next showing.
 * The web keeps nothing of its own (the browser's cache does). Pure but for the file system given (test/seenPhotos.test.ts).
 */

/** the folder's limit: the oldest files go above it (≈ 500 photos of ~0.4 MB) */
export const SEEN_MAX_BYTES = 200 * 1024 * 1024;

export type SeenFs = {
  /** the folder of all the people's seen photos (`file://…/Caches/seen`), or null — no such folder (the web) */
  root: () => string | null;
  exists: (uri: string) => boolean;
  /** download `url` to the file `uri` (its folder made first); rejects on any failure */
  download: (url: string, uri: string) => Promise<void>;
  list: (dir: string) => { uri: string; size: number; modified: number; dir?: boolean }[];
  /** a file, or a folder with all in it */
  remove: (uri: string, dir?: boolean) => void;
};

const safe = (s: string) => s.replace(/[^A-Za-z0-9-]/g, "");

/** The seen photos of one person (pure but for the file system). */
export class SeenPhotos {
  private here = new Map<string, boolean>();
  private loading = new Set<string>();
  private listeners = new Set<() => void>();
  private gen = 0;

  constructor(
    private fs: SeenFs,
    private userId: string,
  ) {}

  private dir(): string | null {
    const root = this.fs.root();
    return root ? `${root.replace(/\/$/, "")}/${safe(this.userId)}` : null;
  }

  /** the file of a photo on this phone, or undefined (not seen yet / no folder) */
  uri(fileId: string): string | undefined {
    const dir = this.dir();
    if (!dir) return undefined;
    const uri = `${dir}/${safe(fileId)}.jpg`;
    let has = this.here.get(uri);
    if (has === undefined) {
      try {
        has = this.fs.exists(uri);
      } catch {
        has = false;
      }
      this.here.set(uri, has);
    }
    return has ? uri : undefined;
  }

  /** keep the picture of `url` for the photo (once; nothing when there is no folder or it is already kept) */
  keep(fileId: string, url: string): void {
    const dir = this.dir();
    if (!dir || this.uri(fileId)) return;
    const uri = `${dir}/${safe(fileId)}.jpg`;
    if (this.loading.has(uri)) return;
    this.loading.add(uri);
    const gen = this.gen;
    void this.fs
      .download(url, uri)
      .then(() => {
        if (gen !== this.gen) return void this.drop(uri); // signed out meanwhile: nothing stays
        this.here.set(uri, true);
        this.trim(dir, uri);
        this.tell();
      })
      .catch(() => this.drop(uri)) // no half file; tried again at the next showing
      .finally(() => this.loading.delete(uri));
  }

  subscribe(f: () => void): () => void {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  }

  /** sign-out: the person's folder goes with every other person's (forgetSeenPhotos) */
  forget(): void {
    this.gen++;
    this.here.clear();
  }

  private drop(uri: string): void {
    try {
      if (this.fs.exists(uri)) this.fs.remove(uri);
    } catch {
      /* the next sweep */
    }
  }

  /** above the limit: the oldest files go (never the one just kept) */
  private trim(dir: string, keep: string): void {
    let files: { uri: string; size: number; modified: number }[];
    try {
      files = this.fs.list(dir);
    } catch {
      return;
    }
    let total = files.reduce((n, f) => n + f.size, 0);
    for (const f of [...files].sort((a, b) => a.modified - b.modified)) {
      if (total <= SEEN_MAX_BYTES) break;
      if (f.uri === keep) continue;
      try {
        this.fs.remove(f.uri);
        this.here.set(f.uri, false);
        total -= f.size;
      } catch {
        /* the next time */
      }
    }
  }

  private tell(): void {
    for (const f of this.listeners) f();
  }
}

let shared: { userId: string; seen: SeenPhotos } | null = null;
let fsGiven: SeenFs | null | undefined;
/** tests: the file system to use (undefined — the phone's) */
export function setSeenFs(fs: SeenFs | null | undefined): void {
  fsGiven = fs;
  shared = null;
}

/** the seen photos of the person signed in (null — no folder: the web) */
export function seenPhotosOf(userId: string): SeenPhotos | null {
  const fs = fsGiven !== undefined ? fsGiven : deviceFs();
  if (!fs || !fs.root()) return null;
  if (shared?.userId !== userId) shared = { userId, seen: new SeenPhotos(fs, userId) };
  return shared.seen;
}

/** sign-out: every seen photo leaves the phone */
export function forgetSeenPhotos(): void {
  shared?.seen.forget();
  shared = null;
  const fs = fsGiven !== undefined ? fsGiven : deviceFs();
  const root = fs?.root();
  if (!fs || !root) return;
  try {
    for (const d of fs.list(root)) fs.remove(d.uri, d.dir);
  } catch {
    /* nothing kept, or the next sign-out */
  }
}

let device: SeenFs | null | undefined;
/** expo-file-system on a phone; loaded on first use (the web and node do not load it) */
function deviceFs(): SeenFs | null {
  if (device !== undefined) return device;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const os = (require("react-native") as typeof import("react-native")).Platform.OS;
    if (os === "web") return (device = null);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Directory, File, Paths } = require("expo-file-system") as typeof import("expo-file-system");
    device = {
      root: () => new Directory(Paths.cache, "seen").uri,
      exists: (uri) => new File(uri).exists,
      download: async (url, uri) => {
        const file = new File(uri);
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        await File.downloadFileAsync(url, file, { idempotent: true });
      },
      list: (dir) => {
        const d = new Directory(dir);
        if (!d.exists) return [];
        return d.list().map((x) =>
          x instanceof File ? { uri: x.uri, size: x.size ?? 0, modified: x.lastModified ?? x.modificationTime ?? 0 } : { uri: x.uri, size: 0, modified: 0, dir: true },
        );
      },
      remove: (uri, dir) => (dir ? new Directory(uri) : new File(uri)).delete(),
    };
  } catch {
    device = null;
  }
  return device;
}
