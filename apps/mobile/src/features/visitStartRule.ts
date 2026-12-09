/**
 * #3780 п.4 (DS А8 «Время», З19): «Начало» выезда — ОДНО поле, без «− 10:00 AM +» под ним. Что в его списке:
 * сначала первые 12 свободных окон дня (своей группой, подпись «свободно»), затем все остальные шаги рабочего дня по порядку
 * («другое время»: занятое — можно, предупреждение `formWarnings` остаётся), выбранная минута всегда в списке. Чистое правило —
 * test/visitStartRule.test.ts (react-native здесь не нужен).
 */
export type StartItem = { minute: number; free: boolean };

export function startItems(slots: number[], chosen: number, from: number, to: number, step: number): StartItem[] {
  const free = slots.slice(0, 12);
  const freeSet = new Set(free);
  const rest = new Set<number>();
  for (let m = from; m <= to; m += Math.max(1, step)) if (!freeSet.has(m)) rest.add(m);
  if (!freeSet.has(chosen)) rest.add(chosen);
  return [
    ...[...free].sort((x, y) => x - y).map((minute) => ({ minute, free: true })),
    ...[...rest].sort((x, y) => x - y).map((minute) => ({ minute, free: false })),
  ];
}
