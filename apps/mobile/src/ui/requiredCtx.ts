/** #5229: how a field learns about the «*» from around it (ui/requiredMark) */
import { createContext } from "react";

/** a required control that is not handed the form's binding itself (a picker inside `FieldAnchor` / `Anchored`) */
export const RequiredCtx = createContext(false);
/** the caption above the field already shows the «*»: the field under it does not repeat it */
export const CaptionedCtx = createContext(false);
