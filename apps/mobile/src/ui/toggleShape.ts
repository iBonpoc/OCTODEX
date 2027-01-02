import { nestedRadius, radius } from "@octo/design-tokens";

/** #5349 (founder 25.12: «делать везде квадратная… все одинаково»): the corners of the switch (`Toggle`; the slider's knob) — the
 *  track as a segment (DS §2.2а), the knob concentric in it (the track's radius minus the gap between their edges). No RN here. */
export const toggleShape = ({ h, knob }: { h: number; knob: number }) => ({ track: radius.segment, knob: nestedRadius(radius.segment, (h - knob) / 2) });
