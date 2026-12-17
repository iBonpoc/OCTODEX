/**
 * #1080 PR-2 (docs/specs/86 §3а): a photo of another device, once seen, is kept on this phone —
 * `Paths.cache/seen/<user>/<company>/<file>.jpg` (audit G-photo-path §5, variant А). The next time it is shown from that
 * file: no signed address, no network (rule 6), no reload every 13 minutes. A picture after `uploaded` never changes (the
 * bucket's policy does not let it be replaced), so a file by the photo's id is safe to keep.
 * - Per person and company: another person on this phone never sees what the first one saw; when the person opens the app,
 *   the folders of other people and of companies they left go (security-check PR-2); sign-out wipes the whole folder
 *   (cloud/auth.tsx → forgetSeenPhotos) — a client's house does not stay on the phone after it.
 * - A download goes to `<file>.jpg.<n>.part` and is moved in place only when whole (Android writes straight into the
 *   destination: a phone switched off midway would leave a cut picture forever — code review PR-2); a failed one leaves
 *   nothing and is not tried again for a minute.
 * - «The file is here» is checked again every 30 s (iOS may empty Caches while the app sleeps).
 * - At most SEEN_MAX_BYTES per person and company: the oldest files go first; the size is counted in memory.
 * The web keeps nothing of its own (the browser's cache does). Pure but for the file system given (test/seenPhotos.test.ts).
 */
import { needsCloud, photoKey, type ShownPhoto } from "./signedPhotos";

/** the folder's limit: the oldest files go above it (≈ 500 photos of ~0.4 MB) */
export const SEEN_MAX_BYTES = 200 * 1024 * 1024;
/** «the file is here» is believed this long, then checked again */
export const SEEN_RECHECK_MS = 30_000;
/** a download that failed is not tried again before this */
export const SEEN_RETRY_MS = 60_000;

export type SeenFs = {
  /** the folder of all the people's seen photos (`file://…/Caches/seen`), or null — no such folder (the web) */
  root: () => string | null;
  exists: (uri: string) => boolean;
  /** download `url` to the file `uri` (its folder made first); rejects on any failure (expo-file-system: a non-2xx too) */
  download: (url: string, uri: string) => Promise<void>;
  /** move a whole download in place (over a file there) */
  move: (from: string, to: string) => void;
  list: (dir: string) => { uri: string; size: number; modified: number; dir?: boolean }[];
  /** a file, or a folder with all in it */
  remove: (uri: string, dir?: boolean) => void;
};

/** a name part used as is, or null: a uuid-like id only — anything else is never a path (no «..», no «/», no two ids made one) */
const part = (s: string): string | null => (/^[A-Za-z0-9-]{1,64}$/.test(s) ? s : null);
const name = (uri: string) => {
  const u = uri.replace(/\/+$/, ""); // a folder's uri ends with «/»
  return u.slice(u.lastIndexOf("/") + 1);
};

/** The seen photos of one person in one company (pure but for the file system and the clock). */
export class SeenPhotos {
  private here = new Map<string, { has: boolean; at: number }>();
  private loading = new Set<string>();
  private failedAt = new Map<string, number>();
  private listeners = new Set<() => void>();
  private gen = 0;
  private total: number | null = null;
  private n = 0;

  constructor(
    private fs: SeenFs,
    private userId: string,
    private companyId: string,
    private now: () => number = Date.now,
  ) {}

  private dir(): string | null {
    const root = this.fs.root();
    const u = part(this.userId);
    const c = part(this.companyId);
    return root && u && c ? `${root.replace(/\/$/, "")}/${u}/${c}` : null;
  }

  private fileOf(fileId: string): string | null {
    const dir = this.dir();
    const id = part(fileId);
    return dir && id ? `${dir}/${id}.jpg` : null;
  }

  /** the file of a photo on this phone, or undefined (not seen yet / no folder) */
  uri(fileId: string): string | undefined {
    const uri = this.fileOf(fileId);
    if (!uri) return undefined;
    const t = this.now();
    let h = this.here.get(uri);
    if (!h || t - h.at >= SEEN_RECHECK_MS) {
      let has = false;
      try {
        has = this.fs.exists(uri);
      } catch {
        has = false;
      }
      this.here.set(uri, (h = { has, at: t }));
    }
    return h.has ? uri : undefined;
  }

  /** keep the picture of `url` for the photo (once; nothing when there is no folder, it is kept, or it failed a minute ago) */
  keep(fileId: string, url: string): void {
    const uri = this.fileOf(fileId);
    if (!uri || this.uri(fileId) || this.loading.has(uri)) return;
    const failed = this.failedAt.get(uri);
    if (failed != null && this.now() - failed < SEEN_RETRY_MS) return;
    this.loading.add(uri);
    const gen = this.gen;
    const tmp = `${uri}.${this.now().toString(36)}${++this.n}.part`;
    void this.fs
      .download(url, tmp)
      .then(() => {
        // signed out meanwhile: only this download's own part goes (never a file a new sign-in kept)
        if (gen !== this.gen) return void this.drop(tmp);
        this.fs.move(tmp, uri);
        this.here.set(uri, { has: true, at: this.now() });
        this.failedAt.delete(uri);
        this.grow(uri);
        this.tell();
      })
      .catch(() => {
        this.drop(tmp);
        this.failedAt.set(uri, this.now());
      })
      .finally(() => this.loading.delete(uri));
  }

  subscribe(f: () => void): () => void {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  }

  /** sign-out: nothing of a download on its way is kept */
  forget(): void {
    this.gen++;
    this.here.clear();
  }

  private drop(uri: string): void {
    try {
      if (this.fs.exists(uri)) this.fs.remove(uri);
    } catch {
      /* the next sign-out */
    }
  }

  /** the folder's files (parts left by a download cut midway go here) */
  private files(dir: string): { uri: string; size: number; modified: number }[] {
    let all: { uri: string; size: number; modified: number; dir?: boolean }[];
    try {
      all = this.fs.list(dir);
    } catch {
      return [];
    }
    const out: { uri: string; size: number; modified: number }[] = [];
    for (const f of all) {
      if (f.dir) continue;
      if (name(f.uri).endsWith(".part") && !this.loadingPart(f.uri)) this.drop(f.uri);
      else if (name(f.uri).endsWith(".jpg")) out.push(f);
    }
    return out;
  }

  private loadingPart(uri: string): boolean {
    return [...this.loading].some((u) => uri.startsWith(`${u}.`));
  }

  /** a file kept: counted, and above the limit the oldest go (never the one just kept). The folder is read once, then counted */
  private grow(kept: string): void {
    const dir = this.dir();
    if (!dir) return;
    if (this.total == null) this.total = this.files(dir).reduce((n, f) => n + f.size, 0);
    else {
      const f = this.files(dir).find((x) => x.uri === kept);
      this.total += f?.size ?? 0;
    }
    if (this.total <= SEEN_MAX_BYTES) return;
    const files = this.files(dir).sort((a, b) => a.modified - b.modified);
    let total = files.reduce((n, f) => n + f.size, 0);
    for (const f of files) {
      if (total <= SEEN_MAX_BYTES) break;
      if (f.uri === kept) continue;
      try {
        this.fs.remove(f.uri);
        this.here.set(f.uri, { has: false, at: this.now() });
        total -= f.size;
      } catch {
        /* the next time */
      }
    }
    this.total = total;
  }

  private tell(): void {
    for (const f of this.listeners) f();
  }
}

let shared: { who: string; seen: SeenPhotos } | null = null;
let pruned = "";
let fsGiven: SeenFs | null | undefined;
/** tests: the file system to use (undefined — the phone's) */
export function setSeenFs(fs: SeenFs | null | undefined): void {
  fsGiven = fs;
  shared = null;
  pruned = "";
}
const fsNow = () => (fsGiven !== undefined ? fsGiven : deviceFs());

/**
 * the seen photos of the person signed in, in the company open (null — no folder: the web). `companies` — every company of
 * the person: the folders of other people and of companies left go (once per such list).
 */
export function seenPhotosOf(userId: string, companyId: string, companies: readonly string[]): SeenPhotos | null {
  const fs = fsNow();
  const root = fs?.root();
  if (!fs || !root) return null;
  const mark = `${userId}|${[...companies].sort().join(",")}`;
  if (pruned !== mark) {
    pruned = mark;
    prune(fs, root, userId, companies);
  }
  const who = `${userId}|${companyId}`;
  if (shared?.who !== who) shared = { who, seen: new SeenPhotos(fs, userId, companyId) };
  return shared.seen;
}

function prune(fs: SeenFs, root: string, userId: string, companies: readonly string[]): void {
  try {
    for (const d of fs.list(root)) if (name(d.uri) !== userId) fs.remove(d.uri, d.dir);
    const mine = `${root.replace(/\/$/, "")}/${userId}`;
    if (!part(userId) || !fs.exists(mine)) return;
    for (const d of fs.list(mine)) if (!companies.includes(name(d.uri))) fs.remove(d.uri, d.dir);
  } catch {
    /* the next opening */
  }
}

/** sign-out: every seen photo leaves the phone */
export function forgetSeenPhotos(): void {
  shared?.seen.forget();
  shared = null;
  pruned = "";
  const fs = fsNow();
  const root = fs?.root();
  if (!fs || !root) return;
  try {
    for (const d of fs.list(root)) fs.remove(d.uri, d.dir);
  } catch {
    /* nothing kept, or the next opening (seenPhotosOf removes other people's folders) */
  }
}

/**
 * The address a tile loads (pure; cloud/photoUrl.ts): the copy on this phone; else the copy kept when it was seen; else
 * the signed address of the cloud's file — and once it comes, the phone keeps the picture. Nothing for a refused or
 * preparing photo (no object), nor without a cloud company.
 */
export function pickUrl(
  p: ShownPhoto,
  c: { companyId?: string; photos?: { url: (key: string, sure?: boolean) => string | undefined } | null; kept?: Pick<SeenPhotos, "uri" | "keep"> | null },
): string | undefined {
  if (p.uri) return p.uri;
  if (!c.photos || !c.companyId || !needsCloud(p)) return undefined;
  const file = c.kept?.uri(p.id);
  if (file) return file;
  const url = c.photos.url(photoKey(c.companyId, p.id), p.inCloud === true);
  if (url) c.kept?.keep(p.id, url);
  return url;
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
      move: (from, to) => {
        const dest = new File(to);
        if (dest.exists) dest.delete();
        new File(from).moveSync(dest);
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
