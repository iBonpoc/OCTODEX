/** #5461: when the app may count drafts again by itself, and what it says — pure (RecountDrafts.tsx runs it) */
import { planWrites } from "@/data/selectors";
import type { DB, Role } from "@/data/types";
import type { DictKey } from "@/i18n";
import { moduleFullScreen, type Recounted } from "@/modules/registry";
import { seeCosts } from "./access";
import { isEditCtx, type EstimateDraft } from "./estimateDraft";

/**
 * Who and when: the prices and our costs are his to see (without the costs the new lines would be saved without them, and the profit would lie), the
 * company writes (its plan is paid), there is network and the server's data was read in this run — an old cache is never written over what others did.
 */
export const mayRecount = (s: { db: Pick<DB, "company" | "costsVisible">; role: Role; mode: Parameters<typeof seeCosts>[2]; online: boolean; serverRead: boolean }, now = Date.now()): boolean =>
  s.online && s.serverRead && seeCosts(s.db, s.role, s.mode) && planWrites(s.db.company?.plan, now);

/** not over a drawing (a module's full screen), a client's page, a signature, a sign-in, an estimate's editor (its «Готово» would meet a version it did
 *  not open on) or an estimate opened to be sent (`?send=1`) */
export function recountHere(path: string, send?: unknown): boolean {
  if (send === "1") return false;
  const [a, b, c] = path.split("/").filter(Boolean);
  if (a === "module") return !moduleFullScreen(b, c);
  return !(a === "p" || a === "f" || a === "auth" || a === "legal" || (a === "estimate" && (b === "signature" || b === "new")));
}

/** the saved estimates with edits waiting on this phone: they are not counted under the person's hands */
export const editedEstimates = (drafts: readonly Pick<EstimateDraft, "ctx" | "estimateId">[]): Set<string> => new Set(drafts.filter((d) => isEditCtx(d.ctx)).map((d) => d.estimateId));

type Say = { t: (k: DictKey, p?: Record<string, string | number>) => string; money: (cents: number) => string; moneyWhole: (cents: number) => string };
const NAME_MAX = 20;
/**
 * The toast's words, two lines at 390: nothing when no sum the client sees changed; one estimate — its sums (whole dollars, rule 31; cents when the
 * dollars are the same), the main option's first; another option or a line he may add — by its name, the rest in a word; no total to say — without them.
 */
export function recountSaid(list: readonly Recounted[], { t, money, moneyWhole }: Say): string | null {
  const moved = list.filter((x) => !x.cents || x.cents.was !== x.cents.now || !!x.others?.length);
  const one = moved[0];
  if (!one) return null;
  if (moved.length > 1) return t("rc5461.many", { n: moved.length });
  if (!one.cents) return t("rc5461.plain");
  const main = one.cents.was !== one.cents.now;
  const [first, ...later] = one.others ?? [];
  const { was, now } = main || !first ? one.cents : first;
  const rest = main ? (one.others ?? []) : later;
  const say = moneyWhole(was) === moneyWhole(now) ? money : moneyWhole;
  const sums = { was: say(was), now: say(now) };
  const cut = (x: string) => (x.length > NAME_MAX ? `${x.slice(0, NAME_MAX - 1).trimEnd()}…` : x);
  const text = main || !first ? t("rc5461.one", sums) : t("rc5461.named", { name: cut(first.name), ...sums });
  return rest.length ? `${text}. ${t(rest.some((x) => x.kind === "option") ? "rc5461.options" : "rc5461.addons")}` : text;
}
