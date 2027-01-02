/**
 * «Проверить» (#5663, docs/specs/34 §3е): the owner's own door, POST …/lead-intake/check {id} — is GoRix ready to take what comes by this way in.
 * verify_jwt is off, so the person's sign-in goes on to the database as it is and the row's own policy answers (owner and admin of the company,
 * not deleted). Nothing is written: no lead, no line of the journal, no «something came» mark — this check is never taken for Thumbtack's signal.
 * Somebody else's, deleted, not signed in, a bad id — one and the same answer.
 */
import { cors, type Req, type Res } from "./handler.ts";

export interface CheckDeps {
  allowedOrigin: (origin: string) => boolean;
  /** the way in, read with the person's own sign-in; null — not theirs to see; throws when the database does not answer */
  endpoint: (id: string, jwt: string) => Promise<{ enabled: boolean } | null>;
  /** a read by the function's own key, the way a lead comes in; throws when it fails */
  intakeAlive: () => Promise<unknown>;
  log?: (msg: string) => void;
}

/** the link's key never names itself so: it starts with «gxk_» (pathKey) */
export const isCheckDoor = (url: string): boolean => /\/lead-intake\/check\/?$/.test(new URL(url).pathname);
/** a hash no link can have: the read finds nothing and tells only that the service road works */
export const NO_LINK_HASH = "0".repeat(64);
/** the database's answers that mean «not for this person», not «the database is down»: no rights, a sign-in that is over or not ours */
export const isRefusal = (status: number, code?: string): boolean => status === 401 || status === 403 || code === "42501" || /^PGRST30[0-3]$/.test(code ?? "");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWT = /^Bearer\s+([\w-]+\.[\w-]+\.[\w-]+)$/i;
const MAX_BODY = 1024;

export async function checkIntake(req: Req, d: CheckDeps): Promise<Res> {
  const origin = req.header("origin");
  const pageCors = origin && d.allowedOrigin(origin) ? cors(origin) : null;
  const json = (status: number, body: unknown): Res => ({
    status, body: JSON.stringify(body), headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...pageCors },
  });
  if (origin && !pageCors) return json(403, { ok: false, code: "origin" }); // the phone's app sends no origin
  if (req.method === "OPTIONS") return pageCors ? { status: 204, body: "", headers: pageCors } : json(403, { ok: false, code: "origin" });
  if (req.method !== "POST") return json(405, { ok: false, code: "method" });

  const notFound = json(404, { ok: false, code: "not_found" });
  const jwt = JWT.exec(req.header("authorization") ?? "")?.[1];
  const id = jwt ? await idOf(req) : null;
  if (!jwt || !id) return notFound;
  try {
    const way = await d.endpoint(id, jwt);
    if (!way) return notFound;
    if (!way.enabled) return json(200, { ok: true, state: "off" });
    await d.intakeAlive();
    return json(200, { ok: true, state: "ready" });
  } catch {
    d.log?.("intake: check failed");
    return json(503, { ok: false, code: "busy" });
  }
}

async function idOf(req: Req): Promise<string | null> {
  if (Number(req.header("content-length") ?? "0") > MAX_BODY) return null;
  try {
    const raw = await req.text();
    const id = raw.length <= MAX_BODY ? (JSON.parse(raw) as { id?: unknown } | null)?.id : null;
    return typeof id === "string" && UUID.test(id) ? id : null;
  } catch {
    return null;
  }
}
