/** #5517 (review №3): a question that comes by itself waits until no sheet or menu is open; the wait is kept for once, can be taken back and never hangs */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { layerOpened, whenNoLayer } from "../src/ui/openLayers";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("unit:openLayers — nothing is open: at once", () => {
  const f = vi.fn();
  whenNoLayer(f);
  expect(f).toHaveBeenCalledTimes(1);
});
it("unit:openLayers — a menu, then the sheet its item opened: after both, once", () => {
  const f = vi.fn(), menu = layerOpened();
  whenNoLayer(f);
  menu();
  menu();
  const sheet = layerOpened();
  vi.runAllTimers();
  expect(f).not.toHaveBeenCalled();
  sheet();
  vi.runAllTimers();
  expect(f).toHaveBeenCalledTimes(1);
  layerOpened()();
  vi.runAllTimers();
  expect(f).toHaveBeenCalledTimes(1);
});
it("unit:openLayers — taken back: never; the first one opens a window — the next waits for it", () => {
  const no = vi.fn(), next = vi.fn(), menu = layerOpened();
  let own = () => {};
  whenNoLayer(no)();
  whenNoLayer(() => void (own = layerOpened()));
  whenNoLayer(next);
  menu();
  vi.runAllTimers();
  expect([no.mock.calls.length, next.mock.calls.length]).toEqual([0, 0]);
  own();
  vi.runAllTimers();
  expect(next).toHaveBeenCalledTimes(1);
});
