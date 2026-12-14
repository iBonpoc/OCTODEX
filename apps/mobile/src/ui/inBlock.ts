import { createContext, useContext } from "react";
/** DS §11 п.17 (#4358): true inside a form block (`FieldGroup block`) — a field there draws no frame and no `in` plate of its own */
export const InBlockCtx = createContext(false);
export const useInBlock = () => useContext(InBlockCtx);
