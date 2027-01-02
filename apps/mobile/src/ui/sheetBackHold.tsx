/**
 * #5674: the browser's «назад» over a sheet with typed input — web only (./sheetBackHold.web.tsx). On a phone the sheet is a
 * Modal: Android «Назад» and the swipe come to the sheet itself (`onRequestClose`), there is nothing to hold.
 */
export function SheetBackHold(_: { onBack: () => void }): null {
  return null;
}

/** a sheet takes this «назад»: its question is the one to ask, not the screen's under it */
export const sheetTakesBack = (_: { type: string }): boolean => false;
