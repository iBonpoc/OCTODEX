/**
 * «Команда» и приглашение (wave 7-2, story map S21; docs/specs/13 §3.13, 19 §2 п.3–4). Pure — unit-tested in test/team.test.ts.
 * One role per person in the company (15-flows §4 в.4); one app role for both, the word differs (`roleLabelKey`).
 */
import type { DbRole } from "@/cloud/auth";
import type { DB, Member, Role } from "@/data/types";

/** #2876: the app role «director» is the owner and the admin alike (cloud/repo appRoles) — the word on screen is of the
 *  real role. No `isOwner` (old data) — a person at work is the owner; an invited one is never (owner is not invited). */
export const roleLabelKey = (role: Role, m: Pick<Member, "isOwner" | "pending"> | null | undefined): `role.${Role}` | "role.admin" =>
  role === "director" && !(m && (m.isOwner ?? !m.pending)) ? "role.admin" : `role.${role}`;
/** an invitation never makes an owner: «director» there is the admin */
export const inviteRoleKey = (role: Role) => roleLabelKey(role, null);

/** the roles an owner/admin gives on «Пригласить» (owner is never invited) */
export const INVITE_ROLES: readonly Role[] = ["tech", "sales", "dispatcher", "director"];

/** the server role for the chosen app role: «Администратор» → admin, «Диспетчер» → office; a subcontractor is always «subcontractor» */
export function dbRoleFor(role: Role, kind: "employee" | "sub"): DbRole {
  if (kind === "sub") return "subcontractor";
  return role === "director" ? "admin" : role === "dispatcher" ? "office" : role === "sales" ? "sales" : "tech";
}

/** the link the invited person opens (it carries the token once; the server keeps only its hash) */
export const inviteLink = (origin: string, token: string) => `${origin.replace(/\/+$/, "")}/auth/invite?token=${encodeURIComponent(token)}`;

/** a usable email: something@domain.tld */
export const validInviteEmail = (email: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());

/**
 * The name of a person on screen (wave 7а-2b, S22). Someone who deleted their account has no name in the data (the
 * server does not give it, and a translated word must not sit in the cache or reach a client's PDF): they are
 * «Удалённый пользователь» in the viewer's language. `deleted` — `t` of the screen, or the ready word for pure code.
 * Undefined for an unknown id, so `?? fallback` still works.
 */
export type DeletedWord = string | ((key: "acct.deletedName") => string);
export function memberLabel(m: Pick<Member, "name" | "deleted"> | null | undefined, deleted: DeletedWord): string | undefined {
  if (!m) return undefined;
  if (m.deleted) return typeof deleted === "string" ? deleted : deleted("acct.deletedName");
  return m.name;
}
export const memberName = (db: Pick<DB, "members">, id: string | null | undefined, deleted: DeletedWord): string | undefined =>
  id ? memberLabel(db.members.find((m) => m.id === id), deleted) : undefined;

/** not at work in the company (docs/specs/22 §2): deleted their account or switched off — their leads and tasks go to the
 *  office in «Требует внимания». Invited and not joined yet is not «gone»; an id not in `members` (old data) is not either. */
export const isGone = (m: Pick<Member, "deleted" | "disabled"> | null | undefined): boolean => !!m && (!!m.deleted || !!m.disabled);
/** the member behind an id is not at work any more */
export const goneId = (db: Pick<DB, "members">, id: string | null | undefined): boolean => !!id && isGone(db.members.find((m) => m.id === id));

export type TeamState = "active" | "pending" | "expired" | "disabled";
export function teamState(m: Member, now = Date.now()): TeamState {
  if (m.disabled) return "disabled";
  if (m.pending) return m.expiresAt && Date.parse(m.expiresAt) < now ? "expired" : "pending";
  return "active";
}

/** «Команда»: the people at work first, then the invited, then the switched off. Deleted accounts are not on the team
 *  (S22): they stay in `members` only so old records find them. */
export function teamList(db: DB, now = Date.now()): Member[] {
  const order: Record<TeamState, number> = { active: 0, pending: 1, expired: 1, disabled: 2 };
  return db.members.filter((m) => !m.deleted).map((m, i) => ({ m, i })).sort((a, b) => order[teamState(a.m, now)] - order[teamState(b.m, now)] || a.i - b.i).map((x) => x.m);
}

/** what is done to a person on «Команда»: switch off · bring back · title and HIS · the right to sign · an invitation (new, again, cancel) */
export type TeamAct = "disable" | "enable" | "edit" | "sign" | "invite";

/** the server role behind the app's member (cloud/repo appRoles joins owner and admin into «director») */
export function teamRole(m: Pick<Member, "kind" | "roles" | "isOwner" | "pending">): DbRole {
  if (m.isOwner) return "owner";
  if (m.kind === "sub") return "subcontractor";
  if (m.roles.includes("director")) return roleLabelKey("director", m) === "role.admin" ? "admin" : "owner";
  return m.roles.includes("dispatcher") ? "office" : m.roles.includes("sales") ? "sales" : "tech";
}

/**
 * #5068: who does what to whom, by the server's roles — as strict as the server: set_member_status, invite_member /
 * resend_invitation / revoke_invitation, memberships_update with tg_membership_guard and tg_membership_sign_guard
 * (20261106110000_team_invitations.sql). The whole table «кто → кого» is in test/team.test.ts.
 */
export function roleMay(mine: DbRole, act: TeamAct, target: DbRole): boolean {
  if (mine !== "owner" && mine !== "admin") return false;
  switch (act) {
    case "disable":
    case "enable":
      return mine === "owner" || (target !== "owner" && target !== "admin");
    case "edit":
      return mine === "owner" || target !== "owner";
    case "sign":
      return mine === "owner" && target !== "subcontractor";
    case "invite":
      return target !== "owner";
  }
}

/** the same for two people of the company: the role, and the state the action is for (nobody switches themselves). The last
 *  active owner needs no check: an owner is switched only by another active owner */
export function teamMay(db: Pick<DB, "members" | "me">, act: TeamAct, target: Member): boolean {
  const mine = db.members.find((m) => m.id === db.me);
  if (!mine || teamState(mine) !== "active" || target.deleted || !roleMay(teamRole(mine), act, teamRole(target))) return false;
  const state = teamState(target);
  if (act === "invite") return state === "pending" || state === "expired";
  if (act === "enable") return state === "disabled" && target.id !== db.me;
  return state === "active" && (act !== "disable" || target.id !== db.me);
}

/** the invitation link waits through sign-in / sign-up (the email confirmation may reopen the app) */
const PENDING_KEY = "octo.invite.token.v1";
export const isInviteToken = (t: string | undefined) => !!t && /^[A-Za-z0-9_-]{20,200}$/.test(t);
export async function rememberInvite(token: string, store: { setItem: (k: string, v: string) => Promise<void> }) {
  if (isInviteToken(token)) await store.setItem(PENDING_KEY, token);
}
export async function takeInvite(store: { getItem: (k: string) => Promise<string | null>; removeItem: (k: string) => Promise<void> }): Promise<string | null> {
  const v = await store.getItem(PENDING_KEY);
  if (v) await store.removeItem(PENDING_KEY);
  return isInviteToken(v ?? undefined) ? v : null;
}
export const peekInviteKey = PENDING_KEY;

/** a server refusal → the words of the app (rule 7: no raw server text on screen) */
export type TeamErrorKey = "team.err.otherEmail" | "team.err.expired" | "team.err.already" | "team.err.confirm" | "team.err.noInvite" | "team.err.lastOwner" | "team.err.rights" | "team.err.generic";
export function teamErrorKey(message: string): TeamErrorKey {
  const m = message.toLowerCase();
  if (m.includes("another email")) return "team.err.otherEmail";
  if (m.includes("expired")) return "team.err.expired";
  if (m.includes("already on the team") || m.includes("already accepted")) return "team.err.already";
  if (m.includes("confirm your email")) return "team.err.confirm";
  if (m.includes("no such invitation") || m.includes("invitation is")) return "team.err.noInvite";
  if (m.includes("active owner")) return "team.err.lastOwner";
  if (m.includes("only the owner") || m.includes("only owner") || m.includes("not yourself")) return "team.err.rights";
  return "team.err.generic";
}
