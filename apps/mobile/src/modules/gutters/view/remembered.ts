/** #5555: the last results by what they were made of: the layout of a big house takes a while, and the same estimate is asked about by its screen, its check and its saving */
export function remembered<T>(most: number): (key: string, make: () => T) => T {
  const had = new Map<string, T>();
  return (key, make) => {
    const was = had.get(key);
    if (was !== undefined) return was;
    const v = make();
    had.set(key, v);
    if (had.size > most) had.delete(had.keys().next().value!);
    return v;
  };
}
