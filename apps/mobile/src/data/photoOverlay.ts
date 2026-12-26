/**
 * #4982 (G-13 for photos, К1): a read from the server must not hide a photo of mine whose add or removal still waits in the
 * queue (a «stuck» op does not hold the read, docs/specs/23 §3). `keepPhotoLocal` keeps only what the phone knows of the photos
 * the read HAS (its file, why it was refused); a photo the server has not got yet was lost — a visit's photo (photo.add), a
 * client's (file.add), a module's (module.op photo.add: «Обвести по фото», #812 laid its underlay over a photo that was gone).
 * For these ids the phone's copy is the truth (nobody else edits a photo while its add waits): the last op of mine about the id
 * in the queue's order decides — an add brings the phone's row back where the read lacks it (a visit's photo into its visit,
 * when the read has the visit), a removal takes it out of the read. What goes to the server does not change. «The phone is right»
 * for a while: a photo the office deleted while my add still waits shows until that add goes (the next read takes it away); a tick
 * of a checklist item with this photo is a core record — its stuck change is #4984, not here.
 */
import type { DB, FileItem, Photo } from "./types";
import type { OwnedItem, Owner } from "./outboxOwner";
import { mineOf } from "./outboxOwner";

const ADDS = new Set(["photo.add", "file.add"]);
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : undefined);

/** the photo an op adds or removes, or none */
function photoAct(op: OwnedItem["op"]): { id: string; act: "add" | "gone" } | undefined {
  if (ADDS.has(op.k)) {
    const id = str((op as { id?: unknown }).id);
    return id ? { id, act: "add" } : undefined;
  }
  if (op.k === "photo.remove") {
    const id = str((op as { id?: unknown }).id);
    return id ? { id, act: "gone" } : undefined;
  }
  if (op.k === "module.op" && (op.kind === "photo.add" || op.kind === "photo.remove")) {
    const p = obj(op.payload);
    const id = op.kind === "photo.add" ? str(obj(p?.f)?.id) : str(p?.id);
    return id ? { id, act: op.kind === "photo.add" ? "add" : "gone" } : undefined;
  }
  return undefined;
}

export function keepQueuedPhotos(next: DB, prev: DB, outbox: readonly OwnedItem[], who: Owner | null): DB {
  const last = new Map<string, "add" | "gone">();
  for (const it of mineOf(outbox, who)) {
    const a = photoAct(it.op);
    if (a) last.set(a.id, a.act);
  }
  if (!last.size) return next;
  const gone = (id: string) => last.get(id) === "gone";
  const adds = [...last].filter(([, a]) => a === "add").map(([id]) => id);
  // the read without what waits to be removed
  let files: FileItem[] | undefined = next.files;
  if (files?.some((f) => gone(f.id))) files = files.filter((f) => !gone(f.id));
  let visits = next.visits;
  if (visits.some((v) => v.photos.some((p) => gone(p.id)))) visits = visits.map((v) => (v.photos.some((p) => gone(p.id)) ? { ...v, photos: v.photos.filter((p) => !gone(p.id)) } : v));
  // the phone's rows of what waits to be added, where the read lacks them
  const inFiles = new Set((files ?? []).map((f) => f.id));
  const inVisits = new Set(visits.flatMap((v) => v.photos.map((p) => p.id)));
  const prevFile = new Map((prev.files ?? []).map((f) => [f.id, f]));
  const prevPhoto = new Map<string, { visitId: string; p: Photo }>();
  for (const v of prev.visits) for (const p of v.photos) prevPhoto.set(p.id, { visitId: v.id, p });
  for (const id of adds) {
    const f = prevFile.get(id);
    if (f && !inFiles.has(id)) {
      files = [...(files ?? []), f];
      inFiles.add(id);
    }
    const vp = prevPhoto.get(id);
    if (vp && !inVisits.has(id) && visits.some((v) => v.id === vp.visitId)) {
      visits = visits.map((v) => (v.id === vp.visitId ? { ...v, photos: [...v.photos, vp.p] } : v));
      inVisits.add(id);
    }
  }
  return files === next.files && visits === next.visits ? next : { ...next, visits, ...(files ? { files } : {}) };
}
