import { createContext, useContext, type ReactNode } from "react";
import { nestedRadius } from "@octo/design-tokens";

/**
 * Nested corners (DS §6.1а, founder 10.12.2026 #4044, #4045): an outer surface (`Card`, `Sheet`, `ConfirmDialog`, `ListCard`)
 * hands its nested surfaces their radius — its own radius minus its padding (and frame), not under `radius.nestMin` 4.
 * A nested surface (a field, `Card inner`, `Banner`, `OptionTile`…) reads it with `useNestedRadius(own)`; on the screen's ground
 * (no outer) it keeps its own token. Capsules and circles do not read it (no corner).
 */
const Nest = createContext<number | null>(null);

/** the radius a surface inside this one rounds by: `nestedRadius(r, pad, border)` */
export function NestRadius({ r, pad, border = 0, children }: { r: number; pad: number; border?: number; children: ReactNode }) {
  return <Nest.Provider value={nestedRadius(r, pad, border)}>{children}</Nest.Provider>;
}

/** the outer's nested radius, or `own` on the screen's ground */
export function useNestedRadius(own: number): number {
  return useContext(Nest) ?? own;
}

/** the outer's nested radius or null (a surface that is itself an outer: `Card` in a sheet rounds by the sheet) */
export function useOuterNest(): number | null {
  return useContext(Nest);
}

/**
 * A sheet's glass (DS §6.1 «L1 в шторке», #4120 вариант Г): `Sheet` tells the `Card` lying straight on its glass that it does,
 * and that card draws `surf` with a hairline `bd` frame and no shadow (a shadow under a card on glass is lost on the light theme).
 * A `Card` hands `false` on to its own content: only the sheet's own L1 card changes.
 */
const OnSheet = createContext(false);

export function SheetGround({ on = true, children }: { on?: boolean; children: ReactNode }) {
  return <OnSheet.Provider value={on}>{children}</OnSheet.Provider>;
}

/** true for a surface lying straight on a sheet's glass */
export function useOnSheet(): boolean {
  return useContext(OnSheet);
}
