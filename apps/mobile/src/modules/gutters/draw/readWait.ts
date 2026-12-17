/**
 * #4615: the canvas waits for its measurement — opened by its address (`?m=`) and not read yet (the company's data still on its way,
 * #811). Nothing is drawn meanwhile: the read puts the measurement's own drawing on the canvas, and strokes made before it would go
 * silently. A new canvas (no address) has nothing to read — it never waits.
 */
export const waitsForRead = (opened: string | string[] | undefined, read: boolean): boolean => typeof opened === "string" && opened.length > 0 && !read;
