/**
 * «Готово» / «Смета» of the drawing (#5523): write → «✓ Сохранено» on the button → the next screen. Pure: DrawScreen gives the parts, a unit test the cases.
 * - not written — «failed»: no mark, no way on (the estimate must never be made of a drawing that is not kept);
 * - the person went elsewhere while the mark stood («‹», the client's name) — «left»: nothing opens over where they are now;
 * - a step of «Назад» made while the mark stood is written too, before the next screen reads the drawing.
 */
export async function saveStep(o: { write: () => Promise<"saved" | "nothing" | "failed">; mark: () => Promise<void>; /** still the last press, on this screen */ here: () => boolean }): Promise<"go" | "failed" | "left"> {
  if ((await o.write()) === "failed") return "failed";
  if (!o.here()) return "left";
  await o.mark();
  if (!o.here()) return "left";
  if ((await o.write()) === "failed") return "failed";
  return o.here() ? "go" : "left";
}
