/**
 * The house in volume over the canvas (#5149, DS §19а): the picture, the words of what is tapped, the plate with the colours and the note about the roof.
 * How it is looked at lives here — a turn draws only the house again, not the whole screen — and is kept nowhere: the drawing, its save, the
 * measurement and the estimate are read only.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { breakpoint, space } from "@octo/design-tokens";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme/ThemeProvider";
import { T } from "@/ui/primitives";
import type { ElbowRules } from "../canvas/attrs";
import { ABOUT, fmtLen, type LenFormat } from "../canvas/format";
import { dsWork, runWork } from "../canvas/partKind";
import type { PartNos } from "../canvas/partNo";
import { storyOf } from "../canvas/scene";
import { runLengthIn, type Drawing, type DrawnDownspout, type DrawnRun } from "../geometry";
import { House3D } from "./House3D";
import { houseOf } from "./house";
import { bestLook, centred, lensFor, sameLook, type Look, type Picked } from "./view3";

export function HouseView({ drawing, rules, canvasTurn, reset, onMoved, size, top, edge, nos, lenFormat, dsLen, legend }: {
  drawing: Drawing; /** the company's defaults of the elbows */ rules?: ElbowRules; /** how the plan is turned, radians: the house opens from the same side */ canvasTurn: number;
  /** a press of «Исходный вид» — one more */ reset: number; /** it is looked at not as it opened: there is something to put back */ onMoved: (moved: boolean) => void;
  size: { w: number; h: number }; /** the header and its row of buttons, px */ top: number; edge: { l: number; r: number; b: number };
  nos: PartNos; lenFormat: LenFormat; /** «10′» — the estimate's own feet of a downspout; none — not said */ dsLen: (x: DrawnDownspout, run: DrawnRun["attrs"]) => string | undefined; /** the canvas's plate: each colour in words */ legend: ReactNode;
}) {
  const { t } = useI18n();
  const { c } = useTheme();
  const house = useMemo(() => houseOf(drawing, rules), [drawing, rules]);
  /** the height of the plate and the note: the house stands in the middle of what is left over them */
  const [low, setLow] = useState<number | null>(null);
  const free = Math.max(1, size.h - top - edge.b - (low ?? 0));
  const lens = useMemo(() => lensFor(house.parts, size.w, free, space[4]), [house, size.w, free]);
  const best = useMemo(() => bestLook(house.parts, canvasTurn), [house, canvasTurn]);
  const home = useMemo(() => centred(house.parts, best, lens, space[4]), [house, best, lens]);
  /** null — as it opened */
  const [own, setOwn] = useState<Look | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  useEffect(() => setOwn(null), [reset]);
  // what was picked is gone («Вернуть» of a toast): nothing is picked, the rest is bright again
  const lost = !!picked && !(picked.kind === "ds" ? drawing.downspouts : drawing.runs).some((x) => x.id === picked.id);
  useEffect(() => { if (lost) setPicked(null); }, [lost]);
  const look = own ?? home, moved = !sameLook(look, home);
  useEffect(() => onMoved(moved), [moved, onMoved]);
  const textOf = (p: Picked) => {
    const x = p.kind === "ds" ? drawing.downspouts.find((d) => d.id === p.id) : undefined;
    const r = drawing.runs.find((q) => q.id === (x ? x.runId : p.id));
    if (!r) return "";
    const said = (...words: (string | undefined | false)[]) => words.filter(Boolean).join(" · ");
    // the plan's own words: «№ 6 · 36′ · эт 2», «D4 · 10′», «D3 · 10′ · эт 2», a chain — by its name
    const story = storyOf(r.attrs.story), off = (x ? dsWork(x, r) : runWork(r)) === "remove" && t("mod.gutters.three.off");
    if (!x) return said(t("mod.gutters.runLen", { n: nos.run.get(r.id) ?? 1, len: `${r.byPhoto ? ABOUT : ""}${fmtLen(runLengthIn(r), lenFormat)}` }), story > 1 && t("mod.gutters.story", { n: story }), off);
    return said(
      x.outletOnly ? t("mod.gutters.outlet.no", { n: nos.outlet.get(x.id) ?? 1 }) : t(x.chain ? "mod.gutters.chain.win" : "mod.gutters.ds", { n: nos.ds.get(x.id) ?? 1 }),
      dsLen(x, r.attrs),
      story > 1 && t("mod.gutters.story", { n: story }),
      off,
    );
  };
  return (
    <View testID="draw-3d" style={{ position: "absolute", left: 0, top: 0, width: size.w, height: size.h, paddingTop: top, backgroundColor: c.bg }}>
      {low === null ? null : <House3D
        house={house} lens={lens} look={look} onLook={(f) => setOwn((l) => f(l ?? home))} size={{ w: size.w, h: Math.max(0, size.h - top) }}
        picked={picked} onPick={setPicked} textOf={textOf} storyText={(n) => t("mod.gutters.story", { n })} offText={t("mod.gutters.three.off")}
        turnText={{ left: t("mod.gutters.three.turnLeft"), right: t("mod.gutters.three.turnRight"), up: t("mod.gutters.three.turnUp"), down: t("mod.gutters.three.turnDown") }}
        label={t("mod.gutters.three.a11y", { g: drawing.runs.length, d: nos.ds.size })}
      />}
      <View pointerEvents="none" onLayout={(e) => setLow(Math.round(e.nativeEvent.layout.height))} style={{ position: "absolute", left: edge.l, right: edge.r, bottom: edge.b, alignItems: "center", gap: space[2] }}>
        {legend}
        <View testID="draw-3d-note">
          <T v="caption" tone="mut" center>{[house.roof && t("mod.gutters.three.roof"), house.open && t("mod.gutters.three.open"), t("mod.gutters.three.act")].filter(Boolean).join(size.w < breakpoint.tablet ? "\n" : " ")}</T>
        </View>
      </View>
    </View>
  );
}
