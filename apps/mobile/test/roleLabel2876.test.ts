/** #2876 (возврат п.1): роль `director` в приложении — это и owner, и admin (cloud/repo appRoles). Подпись — по настоящей роли. */
import { describe, expect, it, vi } from "vitest";
import { appRoles } from "../src/cloud/repo";
import { inviteRoleKey, roleLabelKey } from "../src/features/team";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";

vi.mock("../src/cloud/client", () => ({ supabase: null }));

const words = (k: keyof typeof ru) => [ru[k], en[k], es[k]];

describe("#2876: «Владелец» — только владелец, админ — «Администратор»", () => {
  it("приглашённый админ: в приложении роль director, а слово — «Администратор»", () => {
    expect(appRoles("admin")).toContain("director");
    expect(words(roleLabelKey("director", { isOwner: false }))).toEqual(["Администратор", "Admin", "Administrador"]);
    // ещё не принял приглашение (cloud/repo: pending, без isOwner)
    expect(words(roleLabelKey("director", { pending: true }))).toEqual(["Администратор", "Admin", "Administrador"]);
    expect(words(inviteRoleKey("director"))).toEqual(["Администратор", "Admin", "Administrador"]);
    // переключатель компаний — по роли членства
    expect(words("people.switch.role.admin")).toEqual(["администратор", "admin", "administrador"]);
  });
  it("владелец — «Владелец»; старые данные без isOwner — тоже", () => {
    expect(words(roleLabelKey("director", { isOwner: true }))).toEqual(["Владелец", "Owner", "Dueño"]);
    expect(words(roleLabelKey("director", {}))).toEqual(["Владелец", "Owner", "Dueño"]);
    expect(words("people.switch.role.owner")).toEqual(["владелец", "owner", "propietario"]);
  });
  it("прочие роли не меняются", () => {
    expect(roleLabelKey("dispatcher", { isOwner: false })).toBe("role.dispatcher");
    expect(roleLabelKey("tech", null)).toBe("role.tech");
  });
  it("права admin — в тексте не «только владелец»", () => {
    for (const k of ["schs.who", "fix.co.readOnly", "inv.void.why.role", "chk3.directorOnly", "chk2.who", "est.tpl.who", "intake.set.ready.notMine", "mod.gutters.notOnHintStaff", "invite.askAgain", "sync.rejected.moduleHintAsk"] as const) {
      expect(ru[k], k).toMatch(/администратор/i);
      expect(en[k], k).toMatch(/\badmin/i);
      expect(es[k], k).toMatch(/administrador/i);
    }
  });
});
