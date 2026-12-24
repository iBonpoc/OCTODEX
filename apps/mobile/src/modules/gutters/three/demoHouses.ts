/**
 * The 3D trial (not for main): twelve houses to look at (the founder 24.12: «Хочу разные варианты чертежей домов и гатерсов, чтобы посмотреть
 * все») — in the module's list by name, each at /module/gutters/draw?m=gm-demo-h01 … h12, in volume with &view=3d. A downspout for every started
 * 40′ of a line of gutters. Not linked to any demo client: no client, lead or estimate changes by them.
 */
import type { DictKey } from "@/i18n/ru";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../canvas/model";
import type { Drawing, P } from "../geometry";

interface Line { story?: number; at: readonly (readonly [number, number])[]; closed?: true; /** its sides that only come off */ off?: readonly number[]; /** downspouts: on the side, feet from its start */ ds: readonly (readonly [number, number])[]; /** they end on the lower roof */ onRoof?: true }

const HOUSES = {
  h01: [{ at: [[0, 0], [40, 0]], ds: [[0, 38]] }, { at: [[40, 28], [0, 28]], ds: [[0, 38]] }],
  h02: [{ at: [[0, 0], [40, 0], [40, 30], [0, 30]], closed: true, ds: [[0, 2], [0, 38], [2, 2], [2, 38]] }],
  h03: [{ story: 2, at: [[0, 0], [40, 0]], ds: [[0, 38]] }, { story: 2, at: [[40, 28], [0, 28]], ds: [[0, 38]] }],
  h04: [
    { at: [[0, 0], [50, 0], [50, 36], [0, 36]], closed: true, ds: [[0, 2], [0, 48], [1, 34], [2, 25], [3, 2]] },
    { story: 2, at: [[7, 7], [43, 7]], ds: [[0, 33]], onRoof: true },
    { story: 2, at: [[43, 29], [7, 29]], ds: [[0, 33]], onRoof: true },
  ],
  h05: [{ at: [[0, 0], [60, 0], [60, 26], [28, 26], [28, 50], [0, 50]], closed: true, ds: [[0, 2], [0, 58], [1, 24], [3, 22], [4, 26], [5, 25]] }],
  h06: [{ at: [[0, 0], [70, 0], [70, 48], [46, 48], [46, 24], [24, 24], [24, 48], [0, 48]], closed: true, ds: [[0, 2], [0, 35], [0, 68], [1, 46], [2, 22], [4, 11], [6, 2], [7, 2]] }],
  h07: [{ at: [[0, 0], [22, 0], [22, -18], [42, -18], [42, 0], [64, 0], [64, 24], [0, 24]], closed: true, ds: [[0, 2], [2, 2], [2, 18], [4, 20], [6, 2], [6, 62]] }],
  h08: [{ at: [[0, 0], [17, 0], [20, -3], [30, -3], [33, 0], [48, 0], [48, 22], [40, 30], [0, 30]], closed: true, ds: [[0, 2], [4, 13], [7, 2], [7, 38]] }],
  h09: [{ at: [[44, 0], [0, 0], [0, 28], [44, 28]], ds: [[0, 2], [1, 2], [2, 42]] }],
  h10: [
    { at: [[0, 0], [44, 0]], ds: [[0, 2], [0, 42]] },
    { at: [[44, 28], [0, 28]], ds: [[0, 2], [0, 42]] },
    { at: [[58, 4], [80, 4]], ds: [[0, 20]] },
    { at: [[80, 26], [58, 26]], ds: [[0, 2]] },
  ],
  h11: [{ at: [[24, 0], [0, 0]], ds: [[0, 2]] }],
  h12: [{ at: [[0, 0], [40, 0], [40, 26], [0, 26]], closed: true, off: [1, 3], ds: [[0, 38], [2, 38]] }],
} satisfies Record<string, readonly Line[]>;
export type DemoHouse = keyof typeof HOUSES;
export const DEMO_HOUSES = Object.keys(HOUSES) as DemoHouse[];
export const demoHouseId = (h: DemoHouse) => `gm-demo-${h}`;

export function demoHouseOf(h: DemoHouse): Drawing {
  const ft = ([x, y]: readonly [number, number]): P => [x * 12, y * 12];
  const out: Drawing = { runs: [], downspouts: [] };
  (HOUSES[h] as readonly Line[]).forEach((l, n) => {
    const story = l.story ?? 1, id = (i: number) => `gr-demo-${h}-${n}-${i}`;
    for (let i = 0; i < l.at.length - (l.closed ? 0 : 1); i++)
      out.runs.push({ id: id(i), a: ft(l.at[i]!), b: ft(l.at[(i + 1) % l.at.length]!), attrs: { ...DEFAULT_RUN_ATTRS, story, ...(l.off?.includes(i) ? { tearOff: true, install: false as const } : {}) } });
    for (const [side, at] of l.ds)
      out.downspouts.push({ ...DEFAULT_DS_ATTRS, id: `gd-demo-${h}-${out.downspouts.length + 1}`, runId: id(side), atIn: at * 12, ...(l.onRoof ? { bottom: { kind: "lower_roof" as const } } : {}) });
  });
  return out;
}

/** the name of a drawing of the set; null — any other drawing */
export const demoHouseName = (measurementId: string | null | undefined): DictKey | null => {
  const h = DEMO_HOUSES.find((x) => demoHouseId(x) === measurementId);
  return h ? `mod.gutters.three.demo.${h}` : null;
};
