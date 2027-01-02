/**
 * «Готово» / «Смета» of the drawing (#5523): write → «✓ Сохранено» on the button → the next screen. Pure: DrawScreen gives the parts, a unit test the cases.
 * - not written — «failed»: no mark, no way on (the estimate must never be made of a drawing that is not kept);
 * - the person went elsewhere while the mark stood («‹», the client's name) — «left»: nothing opens over where they are now;
 * - «‹» pressed while the write runs — «back»: remembered, the way out is taken once the write has ended, written or refused (the exit says itself what was refused);
 * - a step of «Назад» made while the mark stood is written too, before the next screen reads the drawing.
 */
export async function saveStep(o: { write: () => Promise<"saved" | "nothing" | "failed">; mark: () => Promise<void>; /** still the last press, on this screen */ here: () => boolean; /** «‹» was pressed during the write */ back?: () => boolean }): Promise<"go" | "failed" | "left" | "back"> {
  const write = async () => {
    const r = await o.write();
    if (!o.here()) return r === "failed" ? "failed" : "left";
    return o.back?.() ? "back" : r;
  };
  const first = await write();
  if (first === "failed" || first === "left" || first === "back") return first;
  await o.mark();
  if (!o.here()) return "left";
  const last = await write();
  return last === "failed" || last === "left" || last === "back" ? last : "go";
}
