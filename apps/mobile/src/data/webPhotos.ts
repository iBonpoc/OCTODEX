/**
 * #1523 (G-photo-path Ф-4, §7.10): the web's photos survive a reload. The file picker gives a `blob:` address that lives only
 * while its page is open; a photo taken without the network and not sent yet was lost on a reload («gone»). Now the file is
 * kept in IndexedDB (`octo-photos`) under its `blob:` address the moment it is made (photoUri.madeHere); on the next start
 * every kept file still named by a record on this device gets a new address of this page, and the dead one is read at it —
 * on the screen (photoUri.liveUri) and by the upload (photoPath.photoFileUri, cloud/ops.uploadPhoto waits for it). The ops
 * and the records keep the address as before (rule 16: old builds read the same ops).
 * A kept file no record names any more and older than SWEEP_MIN_AGE_MS goes at the start — the same rule as the phone's
 * folders (data/localFiles.ts): a sent photo is shown from this device only, so it stays while a record names it. Records
 * that cannot be read — nothing goes. Never throws. Pure parts with a fake database: test/webPhotos.test.ts.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fileName, namedInRecords, SWEEP_MIN_AGE_MS, type SweepDeps } from "./localFiles";
import { revivedUri, setRevived } from "./photoPath";

export interface KeptPhoto {
  /** the `blob:` address the photo was made at */
  key: string;
  blob: Blob;
  /** when it was kept (ms) */
  at: number;
}
/** the database the files are kept in (tests give their own) */
export interface WebPhotoDb {
  all(): Promise<KeptPhoto[]>;
  put(p: KeptPhoto): Promise<void>;
  del(key: string): Promise<void>;
}

export const DB_NAME = "octo-photos";
const STORE = "photos";

/** IndexedDB of this browser, or null (the phone, node, a browser that refuses it — a private window) */
function idb(): WebPhotoDb | null {
  const g = globalThis as { indexedDB?: IDBFactory; document?: unknown };
  if (!g.indexedDB || !g.document) return null;
  let opened: Promise<IDBDatabase> | null = null;
  const open = () =>
    (opened ??= new Promise<IDBDatabase>((ok, no) => {
      const r = g.indexedDB!.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "key" });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    }));
  const tx = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await open();
    return new Promise<T>((ok, no) => {
      const r = f(db.transaction(STORE, mode).objectStore(STORE));
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
  };
  return {
    all: () => tx("readonly", (s) => s.getAll() as IDBRequest<KeptPhoto[]>),
    put: (p) => tx("readwrite", (s) => s.put(p)).then(() => undefined),
    del: (key) => tx("readwrite", (s) => s.delete(key)).then(() => undefined),
  };
}

let db: WebPhotoDb | null | undefined;
const dbNow = () => (db === undefined ? (db = idb()) : db);

/** the photo's file kept under its `blob:` address (a photo just made on this page). Never throws: false — not kept */
export async function keepOnWeb(uri: string, to: WebPhotoDb | null = dbNow(), now = Date.now(), read: (u: string) => Promise<Blob> = (u) => fetch(u).then((r) => r.blob())): Promise<boolean> {
  if (!to || !uri.startsWith("blob:")) return false;
  try {
    await to.put({ key: uri, blob: await read(uri), at: now });
    return true;
  } catch {
    return false;
  }
}

/**
 * the start: every kept file a record names (or younger than SWEEP_MIN_AGE_MS, or all of them when the records cannot be
 * read — `named` null) gets an address of this page; the others go. Returns how many were revived and how many went.
 */
export async function reviveKept(from: WebPhotoDb, named: ReadonlySet<string> | null, now: number, makeUrl: (b: Blob) => string): Promise<{ revived: number; gone: number }> {
  let revived = 0;
  let gone = 0;
  for (const p of await from.all()) {
    if (!p || typeof p.key !== "string") continue;
    const keep = named === null || named.has(fileName(p.key)) || !(now - p.at >= SWEEP_MIN_AGE_MS);
    if (keep) {
      if (!revivedUri(p.key)) {
        setRevived(p.key, makeUrl(p.blob));
        revived += 1;
      }
    } else {
      try {
        await from.del(p.key);
        gone += 1;
      } catch {
        // stays for the next start
      }
    }
  }
  return { revived, gone };
}

const deviceRecords: Pick<SweepDeps, "keys" | "read" | "log"> = {
  keys: () => AsyncStorage.getAllKeys(),
  read: (k) => AsyncStorage.getItem(k),
  // eslint-disable-next-line no-console
  log: (what) => console.warn(`[storage] ${what}`),
};

let ready: Promise<void> | null = null;
const listeners = new Set<() => void>();
/** the kept files revived (once per page); resolves at once where there is no IndexedDB. Never rejects */
export function webPhotosReady(): Promise<void> {
  return (ready ??= (async () => {
    const from = dbNow();
    if (!from) return;
    try {
      let named: Set<string> | null = null;
      try {
        named = await namedInRecords(deviceRecords);
      } catch {
        named = null; // a read refused: keep every file
      }
      const r = await reviveKept(from, named, Date.now(), (b) => URL.createObjectURL(b));
      if (r.revived) listeners.forEach((f) => f());
    } catch {
      // IndexedDB refused (a private window): the photos of earlier pages stay as before (the picture sign)
    }
  })());
}
/** a screen is told once the kept files are revived (it shows them then) */
export function onWebPhotos(f: () => void): () => void {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
/** tests: another database (null — none), and the start may run again */
export function setWebPhotoDb(d: WebPhotoDb | null | undefined): void {
  db = d;
  ready = null;
}
