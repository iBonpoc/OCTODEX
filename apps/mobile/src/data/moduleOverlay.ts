/**
 * #812 (G-13, К1): a read from the server must not hide a change of mine that still waits in the queue. The read happens while a
 * change is «stuck» (a refusal «for now» does not hold the read, docs/specs/23 §3), and it replaced the module's data — the change
 * vanished from the screen though it was still to go. Here my module changes still in the queue are laid, in the queue's order,
 * over the module data just read, by the module's own `replay` (ModuleDef). Only mine (the owner), only modules that have `replay`;
 * a replay that throws skips that change (the read is never lost). What goes to the server does not change — only what is shown.
 */
import type { DB } from "./types";
import type { OwnedItem, Owner } from "./outboxOwner";
import { mineOf } from "./outboxOwner";

type Replay = (data: unknown, op: { kind: string; payload: Record<string, unknown>; at?: string }) => unknown;

export function overlayModuleOps(next: DB, outbox: readonly OwnedItem[], who: Owner | null, replayOf: (module: string) => Replay | undefined): DB {
  const mine = mineOf(outbox, who).filter((o) => o.op.k === "module.op");
  if (!mine.length) return next;
  let data = next.moduleData ?? {};
  let changed = false;
  for (const item of mine) {
    if (item.op.k !== "module.op") continue;
    const { module, kind, payload } = item.op;
    const replay = replayOf(module);
    if (!replay || data[module] === undefined) continue;
    try {
      const after = replay(data[module], { kind, payload, at: item.at });
      if (after !== data[module]) {
        data = { ...data, [module]: after };
        changed = true;
      }
    } catch {
      // a change it cannot lay over: shown as the server has it — the queue still sends it
    }
  }
  return changed ? { ...next, moduleData: data } : next;
}
