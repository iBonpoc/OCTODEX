/** #4476: the grid's rows — the items' indexes, `cols` to a row; the last row filled with `null` (an empty cell keeps the widths equal). Pure */
export function gridRows(n: number, cols: number): (number | null)[][] {
  const rows: (number | null)[][] = [];
  for (let i = 0; i < n; i += cols) rows.push(Array.from({ length: cols }, (_, k) => (i + k < n ? i + k : null)));
  return rows;
}
