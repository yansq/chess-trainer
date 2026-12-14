import { describe, expect, it } from "vitest";
import {
  parseAnalysisRestoreState,
  parsePuzzleEditReturnState,
  parseRepertoireJumpState,
} from "../src/shared/navigation";

describe("parseRepertoireJumpState", () => {
  it("parses valid jump state with a moveId or null moveId", () => {
    expect(
      parseRepertoireJumpState({
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnToAnalysis: { gameId: "game-9", moveId: "move-4" },
      }),
    ).toEqual({
      targetBookId: "book-1",
      targetNodeId: "node-2",
      returnToAnalysis: { gameId: "game-9", moveId: "move-4" },
    });

    expect(
      parseRepertoireJumpState({
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnToAnalysis: { gameId: "game-9", moveId: null },
      }),
    ).toEqual({
      targetBookId: "book-1",
      targetNodeId: "node-2",
      returnToAnalysis: { gameId: "game-9", moveId: null },
    });
  });

  it("rejects malformed, missing, empty, or wrongly typed inputs", () => {
    const invalidInputs: unknown[] = [
      null,
      undefined,
      "book-1",
      42,
      [],
      {},
      {
        targetBookId: "",
        targetNodeId: "node-2",
        returnToAnalysis: { gameId: "game-9", moveId: "m1" },
      },
      {
        targetBookId: "book-1",
        targetNodeId: "",
        returnToAnalysis: { gameId: "game-9", moveId: "m1" },
      },
      {
        targetBookId: 123,
        targetNodeId: "node-2",
        returnToAnalysis: { gameId: "game-9", moveId: "m1" },
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnToAnalysis: null,
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnToAnalysis: [],
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnToAnalysis: { gameId: "", moveId: "m1" },
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnToAnalysis: { gameId: "game-9" },
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnToAnalysis: { gameId: "game-9", moveId: 123 },
      },
    ];

    for (const input of invalidInputs) {
      expect(parseRepertoireJumpState(input)).toBeNull();
    }
  });
});

describe("parseAnalysisRestoreState", () => {
  it("parses valid restore state with string or null restoreMoveId", () => {
    expect(parseAnalysisRestoreState({ restoreMoveId: "move-7" })).toEqual({
      restoreMoveId: "move-7",
    });
    expect(parseAnalysisRestoreState({ restoreMoveId: null })).toEqual({
      restoreMoveId: null,
    });
  });

  it("rejects malformed, missing, or wrongly typed inputs", () => {
    const invalidInputs: unknown[] = [
      null,
      undefined,
      "move-7",
      [],
      {},
      { restoreMoveId: undefined },
      { restoreMoveId: 99 },
      { restoreMoveId: { id: "move-7" } },
    ];

    for (const input of invalidInputs) {
      expect(parseAnalysisRestoreState(input)).toBeNull();
    }
  });
});

describe("parsePuzzleEditReturnState", () => {
  it("parses valid returnTo targets", () => {
    expect(parsePuzzleEditReturnState({ returnTo: "/review" })).toEqual({
      returnTo: "/review",
    });
    expect(parsePuzzleEditReturnState({ returnTo: "/puzzles" })).toEqual({
      returnTo: "/puzzles",
    });
  });

  it("rejects malformed or unsupported returnTo targets", () => {
    const invalidInputs: unknown[] = [
      null,
      undefined,
      "/review",
      [],
      {},
      { returnTo: "" },
      { returnTo: "/games" },
      { returnTo: 123 },
    ];

    for (const input of invalidInputs) {
      expect(parsePuzzleEditReturnState(input)).toBeNull();
    }
  });
});
