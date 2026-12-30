import { Fragment, type ReactNode } from "react";
import { View } from "react-native";
import { component, radius, space, spaceHalf, tokens } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Card, Divider, RowView, SectionTitle } from "@/ui/surfaces";
import { T } from "@/ui/primitives";
import { useI18n } from "@/i18n";
import { SECTIONS, UNUSED_TOKENS, type ShowcaseSection } from "./registry";

/** a value that is a colour: hex or rgb(a) */
const isColor = (v: unknown): v is string => typeof v === "string" && /^(#|rgba?\()/.test(v);

/** [path, value] of every leaf of a token group, e.g. ["durFast", 160], ["status.ok.text", "#9CF0A8"] */
export function flatten(value: unknown, path = ""): [string, string | number][] {
  if (Array.isArray(value)) {
    // a short list of numbers (an easing curve) or colours stays one row
    if (value.every((x) => typeof x === "number" || typeof x === "string")) return [[path, value.join(", ")]];
    return value.flatMap((x, i) => flatten(x, `${path}[${i}]`));
  }
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => flatten(v, path ? `${path}.${k}` : k));
  return [[path, value as string | number]];
}

/** the name and the value of a token, together longer than this many characters, do not fit one row at 390: the value stands
 *  under the name, not beside it (#2741 п.3; design-reviewer 25.11: a count of the value alone moved short rows too) */
const ROW_CHARS = 44;

/** a niche module's own tokens (rule 2 exceptions): the drawing canvas storeys, the tape's mark */
const MODULE_ONLY = /^(drawing|drawSign|houseInk|tape)\b|\.(drawing|tape)\b/;

/** the group of `tokens` the section draws; themes show the active theme only */
function groupRows(group: string, themeName: string): [string, string | number][] {
  const v = (tokens as Record<string, unknown>)[group];
  // themes and GoRix «Повышение контраста» (highContrast) — the active theme only
  if (group === "themes" || group === "highContrast") return flatten((v as Record<string, unknown>)[themeName]);
  return flatten(v);
}

function Sample({ group, path, value }: { group: string; path: string; value: string | number }) {
  const { c } = useTheme();
  const { t } = useI18n();
  const box = space[6];
  let sample: ReactNode = <View style={{ width: box }} />;
  if (isColor(value)) {
    sample = <View style={{ width: box, height: box, borderRadius: radius.tip, backgroundColor: value, borderWidth: component.hairline, borderColor: c.bd }} />;
  } else if (typeof value === "number" && (group === "space" || group === "spaceHalf")) {
    sample = <View style={{ width: Math.max(value, spaceHalf.hair), height: space[2], backgroundColor: c.mut }} />;
  } else if (typeof value === "number" && group === "radius") {
    // a corner larger than half the side draws a circle (the platform clamps it): the round roles show as circles
    sample = <View style={{ width: box, height: box, borderWidth: component.hairline, borderColor: c.mut, borderRadius: value }} />;
  }
  // #2741 п.3: a long value (four colours, a font file) took the row and broke the token's name letter by letter —
  // such a value goes on a line of its own under the name, the name keeps the whole width
  const shown = String(value);
  const long = `${group}.${path}`.length + shown.length > ROW_CHARS;
  return (
    <RowView style={{ paddingVertical: space[1] }} >
      <View style={{ width: space[8], alignItems: "flex-start" }}>{sample}</View>
      <View style={{ flex: 1 }}>
        <View testID={`token-${group}.${path}`}>
          <T v="caption" tone="mut">{`${group}.${path}`}</T>
        </View>
        {long ? <T v="caption" tabular>{shown}</T> : null}
        {/* #3571: a token no screen reads says so (registry UNUSED_TOKENS) — the showcase is «как есть» */}
        {UNUSED_TOKENS[`${group}.${path}`] ? (
          <View testID={`token-unused-${group}.${path}`}>
            <T v="caption" tone="mut">{t("ds.tokenUnused")}</T>
          </View>
        ) : null}
      </View>
      {long ? null : <T v="caption" tabular>{shown}</T>}
    </RowView>
  );
}

/** #4694, #4710 (DS §2.2а): what in `radius` is not a role — the legacy capsules (the niche module and nav until their PRs) and the floor of
 *  the nesting formula; every other key is a role and is drawn below, read from the token, so the sample cannot drift */
const NOT_ROLES = new Set(["pill", "chip", "nestMin"]);

/** «Формы»: each role of `radius` as a small control-sized box with its own corner, its token name and number; then the round ones */
function Shapes() {
  const { c } = useTheme();
  const roles = Object.entries(radius).flatMap(([k, r]): [string, number][] => (typeof r === "number" && !NOT_ROLES.has(k) ? [[k, r]] : []));
  const round = Object.entries(radius.round);
  const plate = { backgroundColor: c.surf2, borderWidth: component.hairline, borderColor: c.mut };
  const label = (name: string, value: string) => (
    <>
      <T v="caption" tone="mut">{name}</T>
      <T v="caption" tabular>{value}</T>
    </>
  );
  return (
    <View testID="showcase-shapes" style={{ gap: space[3], paddingVertical: space[2] }}>
      <RowView style={{ flexWrap: "wrap", gap: space[3], alignItems: "flex-start" }}>
        {roles.map(([k, r]) => (
          <View key={k} testID={`showcase-shape-${k}`} style={{ alignItems: "center", gap: spaceHalf.hair }}>
            {/* the sheet rounds its top corners only (DS Б1) */}
            <View
              style={[
                { width: space[8] + space[6], height: component.button.phone },
                plate,
                k === "sheet" ? { borderTopLeftRadius: r, borderTopRightRadius: r } : { borderRadius: r },
              ]}
            />
            {label(`radius.${k}`, String(r))}
          </View>
        ))}
      </RowView>
      <RowView style={{ flexWrap: "wrap", gap: space[3], alignItems: "flex-start" }}>
        {round.map(([k, r]) => (
          <View key={k} testID={`showcase-shape-round-${k}`} style={{ alignItems: "center", gap: spaceHalf.hair }}>
            <View style={[{ width: space[8], height: space[8], borderRadius: r }, plate]} />
            {label(`round.${k}`, "○")}
          </View>
        ))}
      </RowView>
    </View>
  );
}

export function TokenSection({ s }: { s: ShowcaseSection }) {
  const { t } = useI18n();
  const { name } = useTheme();
  return (
    <View testID={`showcase-${s.id}`} style={{ gap: space[3] }}>
      <SectionTitle title={`${t(s.title)} · ${s.ds}`} />
      {s.tokenGroups.map((g) => {
        const rows = groupRows(g, name);
        return (
          <Card key={g}>
            <View testID={`token-group-${g}`}>
              <T v="heading">{g}</T>
            </View>
            {/* a group of the module only says so; a group where only some rows are the module's (themes: the base colours and drawing.*, tape.*) names those rows (#1427 062) */}
            {MODULE_ONLY.test(g) || (rows.length > 0 && rows.every(([p]) => MODULE_ONLY.test(p))) ? (
              <T v="caption" tone="mut">{t("ds.moduleOnly")}</T>
            ) : rows.some(([p]) => MODULE_ONLY.test(p)) ? (
              <T v="caption" tone="mut">{t("ds.moduleOnlySome")}</T>
            ) : null}
            {g === "radius" ? <Shapes /> : null}
            {rows.map(([p, v], i) => (
              <Fragment key={`${p}-${i}`}>
                {i ? <Divider /> : null}
                <Sample group={g} path={p} value={v} />
              </Fragment>
            ))}
          </Card>
        );
      })}
    </View>
  );
}

/** the token blocks of one showcase screen (registry: `screen`) */
export const TokenSections = ({ screen }: { screen: string }) => (
  <>
    {SECTIONS.filter((s) => s.screen === screen && s.tokenGroups.length).map((s) => (
      <TokenSection key={s.id} s={s} />
    ))}
  </>
);
