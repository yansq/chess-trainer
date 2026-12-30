import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import { applyReviewRestore } from "../src/features/review/restore";
import type { ReviewRestoreState } from "../src/shared/navigation";
import type { Puzzle } from "../src/shared/types";

function makePuzzle(
  id: string,
  solutionLine: string[] = ["e2e4", "e7e5"],
): Puzzle {
  return {
    id,
    category: "opening",
    sourceType: "manual",
    sourceGameId: null,
    sourceMoveId: null,
    fen: new Chess().fen(),
    sideToMove: "white",
    title: `Puzzle ${id}`,
    description: "",
    originalMove: null,
    expectedMoves: solutionLine.slice(0, 1),
    solutionLine,
    errorCategory: null,
  };
}

function makeRestore(
  puzzleId: string,
  overrides: Partial<ReviewRestoreState> = {},
): ReviewRestoreState {
  return {
    puzzleId,
    attempt: null,
    answerShown: true,
    hadMistake: false,
    solutionStep: 1,
    message: "已显示答案",
    elapsedMs: 2500,
    ...overrides,
  };
}

describe("applyReviewRestore", () => {
  it("returns a shallow copy of the queue and null restored when restore is null", () => {
    const p1 = makePuzzle("p1");
    const p2 = makePuzzle("p2");
    const original = [p1, p2];

    const result = applyReviewRestore(original, null);

    expect(result.queue).toEqual([p1, p2]);
    expect(result.queue).not.toBe(original);
    expect(result.restored).toBeNull();
  });

  it("returns a shallow copy of the queue and null restored when puzzleId is absent", () => {
    const p1 = makePuzzle("p1");
    const p2 = makePuzzle("p2");
    const original = [p1, p2];

    const result = applyReviewRestore(original, makeRestore("missing"));

    expect(result.queue).toEqual([p1, p2]);
    expect(result.queue).not.toBe(original);
    expect(result.restored).toBeNull();
  });

  it("moves matched puzzle to index 0 while preserving order of remaining puzzles", () => {
    const p1 = makePuzzle("p1");
    const p2 = makePuzzle("p2", ["e2e4", "e7e5", "g1f3"]);
    const p3 = makePuzzle("p3");
    const restore = makeRestore("p2", { solutionStep: 2 });

    const result = applyReviewRestore([p1, p2, p3], restore);

    expect(result.queue.map((p) => p.id)).toEqual(["p2", "p1", "p3"]);
    expect(result.restored).toEqual(restore);
  });

  it("keeps queue order when matched puzzle is already at index 0", () => {
    const p1 = makePuzzle("p1");
    const p2 = makePuzzle("p2");
    const restore = makeRestore("p1", { solutionStep: 0 });

    const result = applyReviewRestore([p1, p2], restore);

    expect(result.queue.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(result.restored).toEqual(restore);
  });

  it("clamps non-null solutionStep to [0, solutionSteps.length] and preserves null", () => {
    const p1 = makePuzzle("p1", ["e2e4", "e7e5"]);
    const pEmpty = makePuzzle("p-empty", []);

    expect(
      applyReviewRestore([p1], makeRestore("p1", { solutionStep: 99 })).restored
        ?.solutionStep,
    ).toBe(2);

    expect(
      applyReviewRestore([p1], makeRestore("p1", { solutionStep: -3 })).restored
        ?.solutionStep,
    ).toBe(0);

    expect(
      applyReviewRestore([pEmpty], makeRestore("p-empty", { solutionStep: 5 }))
        .restored?.solutionStep,
    ).toBe(0);

    expect(
      applyReviewRestore([p1], makeRestore("p1", { solutionStep: null }))
        .restored?.solutionStep,
    ).toBeNull();
  });
});
