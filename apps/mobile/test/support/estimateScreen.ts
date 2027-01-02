/**
 * The estimate's screen is one card, its actions (`useEstimateActions`) and the parts taken out of it (#5571, spec 93 §3): a guard of its text reads them all — every file
 * of the three folders, a new one too.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const FEATURES = join(__dirname, "..", "..", "src", "features");
export const ESTIMATE_SCREEN: readonly string[] = [
  "EstimateCard.tsx",
  "estimate/useEstimateActions.tsx",
  ...["send", "sign", "card"].flatMap((d) => readdirSync(join(FEATURES, "estimate", d)).filter((f) => f.endsWith(".tsx")).sort().map((f) => `estimate/${d}/${f}`)),
];
export const estimateScreenSource = (): string => ESTIMATE_SCREEN.map((f) => readFileSync(join(FEATURES, f), "utf8")).join("\n");
