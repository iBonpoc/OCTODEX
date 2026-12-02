/**
 * #786 Ф-1б (G-photo-path §7.4): which photos still wait on this phone for the queue to send them. A photo is «в очереди»
 * while an op that carries its file is in the outbox: a visit's `photo.add` / `photo.retry`, a module's `module.op` of kind
 * `photo.add` / `photo.retry` (a module's photo: payload.f.id / payload.id). A photo the cloud refused (`upload` set: «не
 * загрузилось», «готовится», «не открывается») has its own note — it is not counted here again («без отказа»).
 * Pure: test/photoQueue.test.ts. The queue's own retry (data/outboxRetry.ts) is not changed (#786, решение 02.12).
 */
import type { Op } from "@/cloud/ops";

const PHOTO_KINDS = new Set(["photo.add", "photo.retry"]);
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const obj = (v: unknown): Record<string, unknown> | undefined => (v && typeof v === "object" ? (v as Record<string, unknown>) : undefined);

/** the photo whose file the op carries, or none (any other op, or a broken one from an older build) */
export function photoIdOf(op: Op | undefined): string | undefined {
  if (!op) return undefined;
  if (op.k === "photo.add" || op.k === "photo.retry") return str(op.id);
  if (op.k === "module.op" && PHOTO_KINDS.has(op.kind)) {
    const p = obj(op.payload);
    return str(obj(p?.f)?.id) ?? str(p?.id);
  }
  return undefined;
}

/** the ids of the photos whose file still waits in these ops (each once, in queue order) */
export function queuedPhotoIds(items: readonly { op: Op }[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const id = photoIdOf(it?.op);
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/** of these photos, the ones waiting in the queue and not refused (no `upload` mark) — «Ждут отправки: N» */
export function waitingPhotos<P extends { id: string; upload?: unknown }>(photos: readonly P[], queued: readonly string[] | ReadonlySet<string>): P[] {
  const q = queued instanceof Set ? queued : new Set(queued as readonly string[]);
  return photos.filter((p) => q.has(p.id) && !p.upload);
}

/** the demo's queue (no ops, only `QueuedAction`): the photos it names, each once. An older save has no `photoId` — none */
export function demoQueuePhotoIds(queue: readonly { photoId?: unknown }[]): string[] {
  const out = new Set<string>();
  for (const q of queue) {
    const id = q && str(q.photoId);
    if (id) out.add(id);
  }
  return [...out];
}
