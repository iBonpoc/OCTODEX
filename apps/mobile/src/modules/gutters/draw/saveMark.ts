/**
 * Where the drawing is saved (founder 09.11, #507): sent, going out, or on the phone only (no connection, it goes out later); nothing
 * before the drawing is first saved. #4129 (B′, 12.12): «on the phone» is said by the banner under the canvas's header in words
 * («Нет сети — сохранено в телефоне») — the round mark in the header is gone (it cut the client's name, #4125). Pure.
 */
export type SaveMark = "none" | "sent" | "sending" | "phone";

export function saveMark(o: { saved: boolean; online: boolean; pending: number }): SaveMark {
  if (!o.saved) return "none";
  if (!o.pending) return "sent";
  return o.online ? "sending" : "phone";
}

/**
 * Is the banner shown under the canvas's header (#4125, both reviewers; #4129): only on the phone — no network, the drawing waits there.
 * «sending» (online, the queue not empty yet) came after every stroke for a moment: the mark blinked and the header jumped; the
 * network itself is said by the sync line (DS §15.3б). «sent» and «none» — nothing, as before.
 */
export const markShown = (m: SaveMark): m is "phone" => m === "phone";
