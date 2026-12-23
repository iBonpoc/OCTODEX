/**
 * How the frame of `Segmented` gets to its place (DS §14.2, §14.3 п.5). The «liquid» way is the answer to a choice; a change of
 * layout alone (the window's width, the font size, the language, a count in a label) is not animated — the frame is just there.
 */
export function segmentMove<K>({ was, value, reduce, hasFrame }: { /** the value the frame last stood at */ was: K | undefined; value: K; reduce: boolean; /** the frame is on the screen */ hasFrame: boolean }): "snap" | "flow" {
  return reduce || !hasFrame || was === value ? "snap" : "flow";
}
