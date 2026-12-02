/**
 * A photo's address the screen may load (e2e 149, CI 08.11) — the same rule as a visit's photo (features/photoUri.ts): on the
 * web a `blob:` of the open page loads; one of an earlier page loads at the address revived from its file kept in IndexedDB
 * (#1523, data/webPhotos.ts), otherwise the tile shows the picture sign, like a photo that lives on the server. One rule for
 * the core and the module, so a measurement's photo also survives a reload.
 */
export { liveUri, madeHere } from "@/features/photoUri";
