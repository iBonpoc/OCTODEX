/**
 * #786 Ф-1а (spec G-photo-path §7.3, §7.10): a photo made smaller for the cloud (photoShrink.ts) is kept in the app's own
 * permanent folder (`Paths.document/octo-photos`), not in the cache: iOS may empty `Caches` before the queue sends it, and
 * the photo was then lost for good («gone»). The queue and the records keep the file's address as before (the ops' format
 * does not change — rule 16, the director's word 02.12); an address in this folder is re-rooted by its file name to this
 * run's document folder, because the iOS container path changes with an app update. An address anywhere else (an old
 * queue's `Caches/…`, the web's `blob:`, the server's photo with none) is read as it is.
 * The web keeps `blob:` addresses; #1523 (Ф-4): their files are kept in IndexedDB (data/webPhotos.ts) and, after a reload,
 * a page's dead `blob:` is read at the address made anew from it (`revivedUri`). Pure parts: test/photoPath.test.ts.
 */

/** #1523: a `blob:` of an earlier page → the address made in this page from its file kept in IndexedDB (data/webPhotos.ts) */
const revived = new Map<string, string>();
export function setRevived(dead: string, live: string): void {
  revived.set(dead, live);
}
export const revivedUri = (uri: string): string | undefined => revived.get(uri);
/** tests: forget every revived address */
export function clearRevived(): void {
  revived.clear();
}

/** the permanent folder of the kept photos, inside the app's document folder */
export const KEEP_DIR = "octo-photos";

/** what the phone's file system does here (tests give their own) */
export interface KeepFs {
  /** this run's document folder as a `file://…/` URI, or null (the web, no file system) */
  docDir(): string | null;
  /** the folder exists (made if not) */
  ensureDir(dirUri: string): void;
  /** the file moved into the folder; its new address */
  move(fileUri: string, dirUri: string): string;
}

const KEPT = new RegExp(`/${KEEP_DIR}/([^/?#]+)$`);

/** the folder's URI under a document folder */
export function keepDirOf(docDir: string): string {
  return `${docDir.endsWith("/") ? docDir : `${docDir}/`}${KEEP_DIR}/`;
}

/**
 * the address of a kept photo under this run's document folder (re-rooted by its name); any other address — or no
 * document folder (the web) — as it is
 */
export function rerooted(uri: string | undefined, docDir: string | null): string | undefined {
  if (!uri || !docDir || !uri.startsWith("file://")) return uri;
  const m = KEPT.exec(uri);
  return m ? `${keepDirOf(docDir)}${m[1]}` : uri;
}

/** the address to read a photo's file at in this run (a kept photo's path re-rooted; anything else as it is) */
export function photoFileUri(uri: string, fs?: KeepFs): string;
export function photoFileUri(uri: string | undefined, fs?: KeepFs): string | undefined;
export function photoFileUri(uri: string | undefined, fs: KeepFs | null = deviceFs()): string | undefined {
  if (uri && uri.startsWith("blob:")) return revived.get(uri) ?? uri;
  if (!fs || !uri) return uri;
  try {
    return rerooted(uri, fs.docDir());
  } catch {
    return uri;
  }
}

/**
 * the file moved into the permanent folder; its new address. Already there, not a `file://` address (the web), no file
 * system or a failed move — the address as it was (the photo is never lost for a failed move). Never throws.
 */
export function keepForever(uri: string, fs: KeepFs | null = deviceFs()): string {
  if (!fs || !uri.startsWith("file://")) return uri;
  try {
    const doc = fs.docDir();
    if (!doc) return uri;
    const dir = keepDirOf(doc);
    if (uri.startsWith(dir)) return uri;
    fs.ensureDir(dir);
    return fs.move(uri, dir);
  } catch {
    return uri;
  }
}

/** expo-file-system on this phone; loaded on first use (the web and the tests in node do not load it) */
let cached: KeepFs | null | undefined;
/** tests: the file system to use instead of the phone's (undefined — the phone's again) */
export function setKeepFs(fs: KeepFs | null | undefined): void {
  cached = fs;
}
function deviceFs(): KeepFs | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const os = (require("react-native") as typeof import("react-native")).Platform.OS;
    if (os === "web") return (cached = null);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Directory, File, Paths } = require("expo-file-system") as typeof import("expo-file-system");
    cached = {
      docDir: () => Paths.document.uri,
      ensureDir: (d) => new Directory(d).create({ intermediates: true, idempotent: true }),
      move: (f, d) => {
        const file = new File(f);
        file.moveSync(new Directory(d));
        return file.uri;
      },
    };
  } catch {
    cached = null;
  }
  return cached;
}
