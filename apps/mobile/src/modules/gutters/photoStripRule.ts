import type { FileItem } from "@/data/types";

/** A measurement's photo as the strip (`PhotoStrip`) shows it. #1441: a photo the cloud refused carries its mark, as a visit's (the strip
 *  shows it and «Повторить»). #4628 (хвост #1080): whether the cloud has the file — the row's own word (`FileItem.inCloud`, repo.ts
 *  `inCloudOf`, #4641), as it is: true — shown at once; false — the row came, the file not yet: never asked; none — not known, asked as
 *  before. Not by `storageKey`: that never says false (CHECKS §9 №181) */
export function stripPhotoOf(f: FileItem): { id: string; kind: "before"; uri?: string; upload?: NonNullable<FileItem["upload"]>; inCloud?: boolean } {
  return { id: f.id, kind: "before", uri: f.uri, ...(f.upload ? { upload: f.upload } : {}), ...(f.inCloud !== undefined ? { inCloud: f.inCloud } : {}) };
}
