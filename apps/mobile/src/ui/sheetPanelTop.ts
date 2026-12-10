/** #1989: the sheet's panel top in the window — its layout's y in the full-screen layer, plus the layer's own top when the keyboard has
 *  moved it (#3847, web). The layout's own place: the slide-in and a drag are transforms and are not in it. */
export function panelTopInWindow(layoutY: number, kb: { top: number } | null | undefined): number {
  return layoutY + (kb ? kb.top : 0);
}
