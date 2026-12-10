/**
 * The save mark at the top of the canvas (founder 09.11, #507: «непонятно, что это за надпись… чтобы было типа кнопка
 * сохранения»): an icon, not words — a cloud with a tick (saved and sent), a cloud with an arrow (saved, going out), a
 * phone (saved on the phone only: no connection, it goes out later). Nothing before the drawing is first saved. A tap
 * says it in words (a toast). Pure: what is known on the phone in, the mark out.
 */
export type SaveMark = "none" | "sent" | "sending" | "phone";

export function saveMark(o: { saved: boolean; online: boolean; pending: number }): SaveMark {
  if (!o.saved) return "none";
  if (!o.pending) return "sent";
  return o.online ? "sending" : "phone";
}

/** #4125 (both reviewers): «phone» is `offline` (no network), not the handset — beside a lead's name the handset read «call him» */
export const SAVE_ICON = { sent: "cloudCheck", sending: "cloudUp", phone: "offline" } as const;

/**
 * Is the mark shown at the top of the canvas (#4125, both reviewers): only on the phone — no network, the drawing waits there.
 * «sending» (online, the queue not empty yet) came after every stroke for a moment: the mark blinked and the header jumped; the
 * network itself is said on «Главная» (`home-sync`). «sent» and «none» — nothing, as before.
 */
export const markShown = (m: SaveMark): m is "phone" => m === "phone";
