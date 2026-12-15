import { expect, test } from "vitest";
import { exampleIndex } from "./sequence";

test("the five checks have equal intervals and hold the final result", () => {
  const positions = [0, 0.19, 0.2, 0.4, 0.6, 0.8, 0.99, 1];
  expect(positions.map((p) => exampleIndex(p, 5))).toEqual([0, 0, 1, 2, 3, 4, 4, 4]);
});

test("jumps and reverse swipes land directly on the matching step", () => {
  expect([0, 0.95, 0.5, 0.1].map((p) => exampleIndex(p, 3))).toEqual([0, 2, 1, 0]);
});
