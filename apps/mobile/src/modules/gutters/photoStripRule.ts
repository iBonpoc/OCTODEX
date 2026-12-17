import type { FileItem } from "@/data/types";

/** A measurement's photo as the strip (`PhotoStrip`) shows it. #1441: a photo the cloud refused carries its mark, as a visit's (the strip
 *  shows it and «Повторить»). #4628 (хвост #1080): a file with its `storageKey` is in the cloud — the strip shows it at once and does not
 *  ask for it by the clock; none — not known, asked as before */
export function stripPhotoOf(f: FileItem): { id: string; kind: "before"; uri?: string; upload?: NonNullable<FileItem["upload"]>; inCloud?: true } {
  return { id: f.id, kind: "before", uri: f.uri, ...(f.upload ? { upload: f.upload } : {}), ...(f.storageKey ? { inCloud: true as const } : {}) };
}
