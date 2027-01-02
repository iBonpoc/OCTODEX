/**
 * #5693: a screen under the open one is not drawn again at every write (a lead's card and 300 rows under an estimate being
 * typed froze a phone for 1,5 s). Pure. Only the screens that are looked at, not typed in: a screen with a draft of its own
 * (editors, the modules' canvas, forms) is drawn as before — it watches the record under it while hidden.
 * The job card too: it waits for the server's credit note to offer the choice (job/[id]), hidden or not.
 * The store's actions read the newest data themselves (dbRef), so one called from a held screen writes over nothing.
 */
const HELD: ReadonlySet<string> = new Set([
  // the tabs (app/(tabs))
  "index", "visits", "triage", "today", "plan", "messages", "clients", "leads", "inbox", "more",
  // lists and cards of the root stack
  "jobs", "estimates", "invoice/index", "money", "tasks", "lead/[id]", "client/[id]",
]);
export const holdsWhenBehind = (routeName: string): boolean => HELD.has(routeName);

type World = { mode: string; role: string; db: { me: string; company: { id: string } | null } };
/** what a screen behind is given: what it had, unless it is another person's, role's or company's world now */
export const heldStore = <T extends World>(held: T, live: T, behind: boolean): T =>
  behind && held.mode === live.mode && held.role === live.role && held.db.me === live.db.me && held.db.company?.id === live.db.company?.id ? held : live;
