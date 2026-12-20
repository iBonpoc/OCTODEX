/**
 * #4852 (DS §19.2б п.3): the QR in an invoice's «How to pay» — ONLY the pay link of the invoice (never any other text), error
 * correction M, drawn as SVG black on white with the quiet zone of 4 modules the standard asks for; the page draws it
 * `doc.qrMm` wide (never below `doc.qrMinMm`). `qrcode-generator` (MIT, no dependencies) — CHECKS §4, #4852 PR2.
 */
import qrcode from "qrcode-generator";
import { print as P } from "@octo/design-tokens";

/** the quiet zone around the code, in modules (ISO/IEC 18004) */
export const QR_QUIET = 4;

/** a pay link as an SVG QR; "" for anything that is not an https link */
export function payQrSvg(url: string | undefined): string {
  if (!url || !/^https:\/\/[^\s"<>]+$/i.test(url)) return "";
  const q = qrcode(0, "M");
  q.addData(url, "Byte");
  q.make();
  const n = q.getModuleCount();
  const size = n + QR_QUIET * 2;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + QR_QUIET} ${y + QR_QUIET}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR"><rect width="${size}" height="${size}" fill="${P.paper}"/><path d="${d}" fill="${P.doc.work.ink}"/></svg>`;
}
