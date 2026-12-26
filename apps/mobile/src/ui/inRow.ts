/**
 * True inside a `RowView` (DS §11 п.5, #5481). A field with a label on its frame keeps room above the frame for the label; in a row
 * with a neighbour (a button, a swatch, a bare choice) centred by the row, it keeps the same room below too — so the neighbour stands
 * on the middle of the FRAME. A column of fields (`FieldGroup`) and a row of fields only (`FieldRow`) say false.
 */
import { createContext, useContext } from "react";

export const InRowCtx = createContext(false);
export const useInRow = () => useContext(InRowCtx);
