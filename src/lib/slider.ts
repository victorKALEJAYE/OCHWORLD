/** Helpers for <AutoSlider> (components/ui/auto-slider.tsx), usable on the server. */
/**
 * Repeat a short list so a moving row never runs out: at least `minItems`
 * items and at least two copies. Items after the first copy are marked
 * `clone` (render them aria-hidden and inert).
 */
export function repeatForSlider<T>(items: T[], minItems = 12) {
  const copies = items.length === 0 ? 1 : Math.max(2, Math.ceil(minItems / items.length));
  const slides = Array.from({ length: copies }, (_, copy) => items.map((item, i) => ({ item, clone: copy > 0, key: `${copy}-${i}` }))).flat();
  return { copies, slides };
}
