/**
 * #5358: «Обновить» reloads the app — whatever a person typed on a screen must be in the one list it asks (ui/dirtySheets). A screen
 * with a form field either registers (`useUnsavedForm`, `useLeaveGuard`, `EditorScreen`) or stands in the list below with its reason.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(__dirname, "../src");
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));

const FIELD = /<(TextField|MoneyField|TextInput|Field)\b/;
const ASKS = /\b(useUnsavedForm|useLeaveGuard)\(|<EditorScreen\b/;
export const unguarded = (code: string): boolean => FIELD.test(code) && !ASKS.test(code);

/** the screens whose fields need no question — only shrinks or grows with a reason said here */
const EXCEPT: Record<string, string> = {
  "app/f/[token].tsx": "a client's public form: the strip is never shown there",
  "app/estimate/signature.tsx": "the signature screen: the strip is hidden",
  "app/estimate/new.tsx": "the builder keeps a draft on the device, a reload brings it back",
  "app/auth/sign-in.tsx": "the sign-in: nothing to save yet",
  "app/settings/delete-account.tsx": "the confirmation word: losing it is the safe way",
  "app/team.tsx": "fields only in sheets — a sheet covers the strip and «О приложении»",
  "app/visit/[id].tsx": "the field is in a sheet",
  "app/estimate/templates.tsx": "the field is in a sheet",
};

const screens = [...walk(join(src, "app")), ...walk(join(src, "modules")).filter((f) => f.endsWith("Screen.tsx"))].filter((f) => f.endsWith(".tsx"));

describe("a screen with a form is asked before «Обновить» (#5358)", () => {
  it("the guard catches a form that registers nothing", () => {
    expect(unguarded('<Screen form><TextField value={v} onChangeText={setV} /></Screen>')).toBe(true);
    expect(unguarded('const u = useUnsavedForm({ dirty }); <TextField value={v} />')).toBe(false);
  });
  it("every screen registers or says why not", () => {
    const open = screens.filter((f) => unguarded(readFileSync(f, "utf8"))).map((f) => relative(src, f)).filter((f) => !(f in EXCEPT));
    expect(open).toEqual([]);
  });
  it("no exception that is not needed", () => {
    const stale = Object.keys(EXCEPT).filter((f) => !unguarded(readFileSync(join(src, f), "utf8")));
    expect(stale).toEqual([]);
  });
});
