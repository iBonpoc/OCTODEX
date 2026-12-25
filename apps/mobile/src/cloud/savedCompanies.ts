/**
 * #5370: the person's companies as the server last confirmed them, kept on the phone per person — so a start without the network (or with a
 * server that does not answer) opens their company from its copy here, never the demo (rule 6).
 * - Written only from a confirmed answer (an empty one too: `[]` — «no companies» is known); read only while the server is silent. It is
 *   never a confirmation itself: auth.tsx keeps `membershipsFor` / `membershipStamp` for the server's answers (the wipe of the companies the
 *   person left and the pushes wait for those).
 * - A phone updated from a version without the list: the one company the person worked in last (`lastCompanyKey`), when its copy here is
 *   theirs and says their role. A second one comes back with the first answer.
 * - The role never opens more than the copy was made for (`roleOffline`); the server checks the rights itself.
 * - It leaves the phone with the person's copies: the sign-out (signOutWipe.ts), the account deletion (the prefix `octo.company.` —
 *   deleteAccount.ts), another person's confirmed answer.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { cloudCacheKey } from "@/data/cacheKey";
import { DB_ROLES, lastCompanyKey, type DbRole, type Membership } from "./membershipSync";

const SAVED_PREFIX = "octo.company.list.v1.";
export const savedCompaniesKey = (userId: string) => `${SAVED_PREFIX}${userId}`;
const isRole = (v: unknown): v is DbRole => typeof v === "string" && (DB_ROLES as readonly string[]).includes(v);

/** the stored text → the list; null — nothing stored or a broken record (a row of it broken — all of it: never half a list) */
export function parseSaved(raw: string | null): Membership[] | null {
  if (raw === null) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return null;
    const out: Membership[] = [];
    for (const m of v as Partial<Membership>[]) {
      if (typeof m?.companyId !== "string" || !m.companyId || typeof m.companyName !== "string" || !isRole(m.role)) return null;
      out.push({ companyId: m.companyId, companyName: m.companyName, role: m.role, ...(typeof m.createdAt === "string" ? { createdAt: m.createdAt } : {}) });
    }
    return out;
  } catch {
    return null;
  }
}

/** what each role holds besides its own: the only pairs that can be compared. Office and sales, sales and tech each have something the
 *  other does not — they are not here on purpose */
const HOLDS: Record<DbRole, readonly DbRole[]> = {
  owner: ["admin", "office", "sales", "tech", "subcontractor"],
  admin: ["office", "sales", "tech", "subcontractor"],
  office: ["tech", "subcontractor"],
  sales: [],
  tech: ["subcontractor"],
  subcontractor: [],
};
/** the role to open with while the server is silent: of the list's and the copy's — the narrower; the two cannot be compared — the copy's
 *  (its data was read for that role). An older copy without a role — the list's */
export function roleOffline(saved: DbRole, copy: DbRole | null): DbRole {
  if (!copy || copy === saved) return saved;
  return HOLDS[copy].includes(saved) ? saved : copy;
}

/** the company's copy on this phone, when it is this person's */
async function copyOf(companyId: string, userId: string): Promise<{ role: DbRole | null; name: string } | null> {
  try {
    const raw = await AsyncStorage.getItem(cloudCacheKey(companyId, userId));
    const v = raw === null ? null : (JSON.parse(raw) as { day?: unknown; role?: unknown; db?: { me?: unknown; company?: { name?: unknown } } } | null);
    // `company` null — opened once, never loaded: nothing to work in
    if (v?.day !== "cloud" || v.db?.me !== userId || !v.db.company) return null;
    return { role: isRole(v.role) ? v.role : null, name: typeof v.db.company.name === "string" ? v.db.company.name : "" };
  } catch {
    return null;
  }
}

/** the person's companies that can be opened here — each has its copy on this phone (without one it would open empty), in no order; none
 *  (or the last answer was «none») — an empty list. Never throws */
export async function readSavedCompanies(userId: string): Promise<Membership[]> {
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(savedCompaniesKey(userId));
  } catch {
    return []; // the phone did not give it: not known now
  }
  const saved = parseSaved(raw);
  if (saved) {
    const found = await Promise.all(saved.map(async (m) => ({ m, copy: await copyOf(m.companyId, userId) })));
    return found.flatMap(({ m, copy }) => (copy ? [{ ...m, role: roleOffline(m.role, copy.role) }] : []));
  }
  const last = await AsyncStorage.getItem(lastCompanyKey(userId)).catch(() => null);
  const copy = last ? await copyOf(last, userId) : null;
  return last && copy?.role ? [{ companyId: last, companyName: copy.name, role: copy.role }] : [];
}

/** a confirmed answer: kept for the next start; other people's lists leave the phone. Never throws */
export async function saveCompanies(userId: string, list: readonly Membership[]): Promise<void> {
  const key = savedCompaniesKey(userId);
  try {
    await AsyncStorage.setItem(key, JSON.stringify(list));
  } catch {
    // the phone is full: an older list beats a closed app — unless it opens what the person does not have any more
    const old = parseSaved(await AsyncStorage.getItem(key).catch(() => null));
    const copies = old ?? (await readSavedCompanies(userId));
    if (copies.some((o) => list.find((m) => m.companyId === o.companyId)?.role !== o.role)) {
      await AsyncStorage.removeItem(key).catch(() => {});
      // its place is free now. Still no room — the old copy's role is not to be believed: without the last company nothing opens from it
      await AsyncStorage.setItem(key, JSON.stringify(list)).catch(() => AsyncStorage.removeItem(lastCompanyKey(userId)).catch(() => {}));
    }
  }
  try {
    const others = ((await AsyncStorage.getAllKeys()) as readonly string[]).filter((k) => k.startsWith(SAVED_PREFIX) && k !== key);
    if (others.length) await AsyncStorage.multiRemove(others);
  } catch {
    // the next confirmed answer tries again
  }
}

/** whose lists are on this phone (normally only the person signed in). Never throws */
export async function savedPeople(): Promise<string[]> {
  const keys = (await AsyncStorage.getAllKeys().catch(() => [])) as readonly string[];
  return keys.filter((k) => k.startsWith(SAVED_PREFIX)).map((k) => k.slice(SAVED_PREFIX.length));
}
