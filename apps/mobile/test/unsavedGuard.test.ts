/**
 * #5358: «Обновить» reloads the app — whatever a person typed must be in the one list it asks (ui/dirtySheets). A component of a screen
 * (app/, features/, modules/) that shows an input OUTSIDE a sheet either registers (`useUnsavedForm`, `useLeaveGuard`, `EditorScreen`)
 * or stands in the list below with a reason the test itself checks. A sheet covers the strip and registers by its own `dirty`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(__dirname, "../src");
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const read = (f: string) => readFileSync(join(src, f), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
const files = ["app", "features", "modules"].flatMap((d) => walk(join(src, d))).filter((f) => f.endsWith(".tsx")).map((f) => relative(src, f));

/** every input of the app, with the components that carry one inside */
const FIELD = /<(TextField|MoneyField|PctField|RatePctField|QtyField|WholeField|NumberField|PctUsdField|TextInput|MultiValueField|PeopleField|MarkupInput|PayMethodField|SignBlock|CompanyTerms|ServiceCategoryEditor|VisitFormFields|NotesTerms|LineRow|SectionHeader|LooseHeader)\b/;
const ASKS = /\b(useUnsavedForm|useLeaveGuard)\(|<EditorScreen\b/;

/** the code without its `<Sheet>…</Sheet>` blocks (the innermost first) */
export const outsideSheets = (code: string): string => {
  const sheet = /<Sheet\b(?:(?!<Sheet\b)[\s\S])*?<\/Sheet>/;
  let out = code;
  while (sheet.test(out)) out = out.replace(sheet, "");
  return out;
};
/** the file cut into its top-level functions, by name */
export const parts = (code: string): { name: string; code: string }[] =>
  code.split(/^(?=(?:export )?(?:default )?(?:async )?function )/m).map((c) => ({ name: /^(?:export )?(?:default )?(?:async )?function (\w+)/.exec(c)?.[1] ?? "", code: c }));
export const unguarded = (code: string): boolean => FIELD.test(outsideSheets(code)) && !ASKS.test(code);

type Reason =
  /** every place that draws `<tag>` is inside a `<Sheet>` */
  | { sheet: string }
  /** the strip is hidden while it is on the screen: the files that say so */
  | { hidden: string[] }
  /** its value lives in whoever draws `<tag>`: each of those asks, or draws it in a sheet */
  | { parent: string }
  /** nothing to lose — said why, and what in the code shows it */
  | { safe: string; shows: RegExp };

const CANVAS = ["modules/gutters/draw/DrawScreen.tsx"];
const PAD = ["features/SignaturePad.tsx"];
const CLIENT = { safe: "a client's public page: the strip is never shown there", shows: /./ };

const EXCEPT: Record<string, Reason> = {
  "app/auth/sign-in.tsx#SignIn": { safe: "the sign-in: nothing to save yet", shows: /signIn/ },
  "app/settings/delete-account.tsx#DeleteAccount": { safe: "the confirmation word: losing it is the safe way", shows: /confirm/i },
  "app/f/[token].tsx#IntakeBody": CLIENT,
  "app/p/[token].tsx#PortalBody": CLIENT,
  "app/estimate/signature.tsx#MySignatureScreen": { hidden: PAD },
  "features/EstimateCard.tsx#OnSiteSign": { hidden: PAD },
  "features/SignBlock.tsx#SignBlock": { hidden: PAD },
  "app/company/[section].tsx#AddressFields": { parent: "AddressFields" },
  "app/company/[section].tsx#BrandEditor": { parent: "BrandEditor" },
  "features/CompanyTerms.tsx#CompanyTerms": { parent: "CompanyTerms" },
  "features/CompanyMarkupField.tsx#MarkupInput": { parent: "MarkupInput" },
  "features/VisitForm.tsx#VisitFormFields": { parent: "VisitFormFields" },
  "features/estimate/LineRow.tsx#LineRowView": { parent: "LineRow" },
  "features/estimate/SectionHeader.tsx#SectionHeaderView": { parent: "SectionHeader" },
  "features/estimate/SectionHeader.tsx#LooseHeader": { parent: "LooseHeader" },
  "features/fields.tsx#MoneyField": { parent: "MoneyField" },
  "features/fields.tsx#PctField": { parent: "PctField" },
  "features/fields.tsx#RatePctField": { parent: "RatePctField" },
  "features/fields.tsx#QtyField": { parent: "QtyField" },
  "features/fields.tsx#WholeField": { parent: "WholeField" },
  "features/payments/PayMethodField.tsx#PayMethodField": { parent: "PayMethodField" },
  "features/lead/SourcePicker.tsx#SourceForm": { sheet: "SourceForm" },
  "features/client/ClientSheets.tsx#PeopleEditSheet": { safe: "the fields are drawn in this sheet's own body", shows: /<Sheet\b[\s\S]*?dirty=/ },
  "modules/gutters/draw/AttrPanel.tsx#SizePick": { hidden: CANVAS },
  "modules/gutters/draw/AttrPanel.tsx#BottomLen": { hidden: CANVAS },
  "modules/gutters/draw/AttrPanel.tsx#DsLength": { hidden: CANVAS },
  "modules/gutters/draw/AttrPanel.tsx#OffsetRow": { hidden: CANVAS },
  "modules/gutters/draw/CornerSketch.tsx#Len": { hidden: CANVAS },
  "modules/gutters/draw/CornerSketch.tsx#CornerTriangle": { hidden: CANVAS },
  "modules/gutters/draw/LengthBody.tsx#LengthBody": { hidden: [...CANVAS, "modules/gutters/draw/ScaleScreen.tsx"] },
};

const open = () => files.filter((f) => !f.startsWith("features/showcase/")).flatMap((f) => parts(read(f)).filter((p) => unguarded(p.code)).map((p) => `${f}#${p.name}`));
/** the parts that draw `<Name` */
const users = (name: string, but: string) => files.filter((f) => !f.startsWith("features/showcase/")).flatMap((f) => parts(read(f)).filter((p) => p.name !== but && new RegExp(`<${name}\\b`).test(p.code)).map((p) => ({ at: `${f}#${p.name}`, code: p.code })));

describe("an input is asked before «Обновить» (#5358)", () => {
  it("the guard catches a form that registers nothing, and lets a sheet be", () => {
    expect(unguarded('<Screen form><TextField value={v} onChangeText={setV} /></Screen>')).toBe(true);
    expect(unguarded('const u = useUnsavedForm({ dirty }); <TextField value={v} />')).toBe(false);
    expect(unguarded('<Sheet dirty={d}><TextField value={v} /></Sheet>')).toBe(false);
    expect(unguarded('<Sheet><TextField value={v} /></Sheet><TextField value={w} />')).toBe(true);
  });
  it("every input outside a sheet registers or says why not", () => {
    expect(open().filter((k) => !(k in EXCEPT))).toEqual([]);
  });
  it("the gutters' input panels are drawn on the canvas only — it hides the strip", () => {
    const tags = /<(AttrBody|DsAttrsView|RunAttrsView|CornerSheet|QuickLength)\b/;
    expect(files.filter((f) => tags.test(read(f)) && !f.startsWith("modules/gutters/draw/"))).toEqual([]);
  });
  it("the job's question about its note stands outside the sections: a hidden tab cannot swallow it", () => {
    const code = read("app/job/[id].tsx");
    const section = code.slice(code.indexOf("const historySection"), code.indexOf("const keys = jobSectionKeys"));
    expect(section).not.toContain("unsaved.sheet");
    expect(code).toContain("{unsaved.sheet}");
  });
  it("«О приложении»: no hook after the early return", () => {
    const code = read("features/UpdateRow.tsx");
    expect(code.indexOf("useApplyUpdate()")).toBeLessThan(code.indexOf("return null"));
  });
  it("no exception that is not needed", () => {
    const now = open();
    expect(Object.keys(EXCEPT).filter((k) => !now.includes(k))).toEqual([]);
  });
  it("every exception's reason holds", () => {
    const wrong = Object.entries(EXCEPT).flatMap(([key, why]) => {
      const [file, name] = key.split("#") as [string, string];
      if ("safe" in why) return why.shows.test(read(file)) ? [] : [`${key}: the code no longer shows «${why.safe}»`];
      if ("hidden" in why) return why.hidden.filter((h) => !/useStripHold\([^;]*"hide"\)/.test(read(h))).map((h) => `${key}: ${h} does not hide the strip`);
      const tag = "sheet" in why ? why.sheet : why.parent;
      const used = users(tag, name);
      if (!used.length) return [`${key}: nobody draws <${tag}>`];
      const bare = used.filter((u) => new RegExp(`<${tag}\\b`).test(outsideSheets(u.code)));
      if ("sheet" in why) return bare.map((u) => `${key}: ${u.at} draws <${tag}> outside a sheet`);
      return bare.filter((u) => !ASKS.test(u.code) && !(u.at in EXCEPT)).map((u) => `${key}: ${u.at} draws <${tag}> and does not ask`);
    });
    expect(wrong).toEqual([]);
  });
});
