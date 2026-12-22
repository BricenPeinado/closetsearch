import { expect, it } from "vitest";
import { distance, descriptor } from "./visual-search";
function sample(flip = false, red = false) {
  const pixel = new Uint8ClampedArray(32 * 32 * 4);
  for (let i = 0; i < 32 * 32; i++) {
    const light = i % 32 < 16 !== flip;
    pixel.set([red ? 255 : 0, light ? 245 : 25, 0, 255], i * 4);
  }
  return descriptor(pixel);
}
it("ranks the same composition ahead of a color change and tolerates horizontal flips", () => {
  expect(distance(sample(), sample())).toBe(0);
  expect(distance(sample(), sample(true))).toBeLessThan(distance(sample(), sample(false, true)));
  expect(() => descriptor(new Uint8ClampedArray(0))).toThrow();
});
