import { expect, it } from "vitest";
import { resaleScenario } from "./resale-calculator";

it("deducts costs and rounds fees to the currency's minor unit", () => {
  expect(resaleScenario(32000, "510", "10", "20", 2)).toEqual({ fee: 5100, result: 11900 });
  expect(resaleScenario(12000, "10105", "10", "500", 0)).toEqual({ fee: 1011, result: -3406 });
  expect(resaleScenario(1000, "10.01", "5.25", "0.01", 2)).toEqual({ fee: 53, result: -53 });
});
it("does not silently interpret missing fees, extra decimals, negative inputs or exponents as money", () => {
  for (const bad of ["", "-50", "1.234", "101", "1e1", "Infinity"])
    expect(resaleScenario(100, "20", bad, "0", 2)).toBeUndefined();
  expect(resaleScenario(2200, "2.5", "10", "5", 0)).toBeUndefined();
});
