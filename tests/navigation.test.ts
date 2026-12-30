import { describe, expect, it } from "vitest";
import {
  parseAnalysisRestoreState,
  parsePuzzleEditReturnState,
  parseRepertoireJumpState,
  parseReviewRestoreState,
} from "../src/shared/navigation";

const validReviewSnapshot = {
  puzzleId: "puzzle-1",
  attempt: {
    fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
    moves: ["e2e4"],
    san: "e4",
    complete: true,
    correct: true,
  },
  answerShown: false,
  hadMistake: false,
  solutionStep: 1,
  message: "正确！请选择复习评级。",
  elapsedMs: 1250,
};

describe("parseReviewRestoreState", () => {
  it("parses valid restore states with null or populated attempt and solutionStep", () => {
    expect(parseReviewRestoreState(validReviewSnapshot)).toEqual(
      validReviewSnapshot,
    );

    const minimalSnapshot = {
      puzzleId: "puzzle-2",
      attempt: null,
      answerShown: true,
      hadMistake: true,
      solutionStep: null,
      message: "",
      elapsedMs: 0,
    };
    expect(parseReviewRestoreState(minimalSnapshot)).toEqual(minimalSnapshot);

    const emptyMovesSnapshot = {
      puzzleId: "puzzle-3",
      attempt: {
        fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        moves: [],
        san: "a3",
        complete: false,
        correct: false,
      },
      answerShown: true,
      hadMistake: true,
      solutionStep: 0,
      message: "已显示答案",
      elapsedMs: 42.5,
    };
    expect(parseReviewRestoreState(emptyMovesSnapshot)).toEqual(
      emptyMovesSnapshot,
    );
  });

  it("rejects malformed, missing, negative, non-integer, or wrongly typed inputs", () => {
    const invalidInputs: unknown[] = [
      null,
      undefined,
      "puzzle-1",
      [],
      {},
      { ...validReviewSnapshot, puzzleId: "" },
      { ...validReviewSnapshot, puzzleId: 123 },
      { ...validReviewSnapshot, attempt: "bad" },
      { ...validReviewSnapshot, attempt: [] },
      {
        ...validReviewSnapshot,
        attempt: { ...validReviewSnapshot.attempt, fen: "" },
      },
      {
        ...validReviewSnapshot,
        attempt: { ...validReviewSnapshot.attempt, moves: "e2e4" },
      },
      {
        ...validReviewSnapshot,
        attempt: { ...validReviewSnapshot.attempt, moves: [""] },
      },
      {
        ...validReviewSnapshot,
        attempt: { ...validReviewSnapshot.attempt, moves: [123] },
      },
      {
        ...validReviewSnapshot,
        attempt: { ...validReviewSnapshot.attempt, san: 123 },
      },
      {
        ...validReviewSnapshot,
        attempt: { ...validReviewSnapshot.attempt, complete: "true" },
      },
      {
        ...validReviewSnapshot,
        attempt: { ...validReviewSnapshot.attempt, correct: 1 },
      },
      { ...validReviewSnapshot, answerShown: "false" },
      { ...validReviewSnapshot, hadMistake: 0 },
      { ...validReviewSnapshot, solutionStep: -1 },
      { ...validReviewSnapshot, solutionStep: 1.5 },
      { ...validReviewSnapshot, solutionStep: Number.MAX_SAFE_INTEGER + 1 },
      { ...validReviewSnapshot, solutionStep: "1" },
      { ...validReviewSnapshot, message: null },
      { ...validReviewSnapshot, elapsedMs: -1 },
      { ...validReviewSnapshot, elapsedMs: Number.NaN },
      { ...validReviewSnapshot, elapsedMs: Number.POSITIVE_INFINITY },
      { ...validReviewSnapshot, elapsedMs: "100" },
    ];

    for (const input of invalidInputs) {
      expect(parseReviewRestoreState(input)).toBeNull();
    }
  });
});

describe("parseRepertoireJumpState", () => {
  it("parses valid analysis jump states with nodeId or null targetNodeId", () => {
    expect(
      parseRepertoireJumpState({
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnTo: { kind: "analysis", gameId: "game-9", moveId: "move-4" },
      }),
    ).toEqual({
      targetBookId: "book-1",
      targetNodeId: "node-2",
      returnTo: { kind: "analysis", gameId: "game-9", moveId: "move-4" },
    });

    expect(
      parseRepertoireJumpState({
        targetBookId: "book-1",
        targetNodeId: null,
        returnTo: { kind: "analysis", gameId: "game-9", moveId: null },
      }),
    ).toEqual({
      targetBookId: "book-1",
      targetNodeId: null,
      returnTo: { kind: "analysis", gameId: "game-9", moveId: null },
    });
  });

  it("parses valid review jump states with nodeId or null targetNodeId", () => {
    expect(
      parseRepertoireJumpState({
        targetBookId: "book-1",
        targetNodeId: null,
        returnTo: { kind: "review", snapshot: validReviewSnapshot },
      }),
    ).toEqual({
      targetBookId: "book-1",
      targetNodeId: null,
      returnTo: { kind: "review", snapshot: validReviewSnapshot },
    });

    expect(
      parseRepertoireJumpState({
        targetBookId: "book-1",
        targetNodeId: "node-9",
        returnTo: { kind: "review", snapshot: validReviewSnapshot },
      }),
    ).toEqual({
      targetBookId: "book-1",
      targetNodeId: "node-9",
      returnTo: { kind: "review", snapshot: validReviewSnapshot },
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
        returnTo: { kind: "analysis", gameId: "game-9", moveId: "m1" },
      },
      {
        targetBookId: "book-1",
        targetNodeId: "",
        returnTo: { kind: "analysis", gameId: "game-9", moveId: "m1" },
      },
      {
        targetBookId: "book-1",
        targetNodeId: undefined,
        returnTo: { kind: "analysis", gameId: "game-9", moveId: "m1" },
      },
      {
        targetBookId: 123,
        targetNodeId: "node-2",
        returnTo: { kind: "analysis", gameId: "game-9", moveId: "m1" },
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnTo: null,
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnTo: [],
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnTo: { kind: "unknown" },
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnTo: { kind: "analysis", gameId: "", moveId: "m1" },
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnTo: { kind: "analysis", gameId: "game-9" },
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnTo: { kind: "analysis", gameId: "game-9", moveId: 123 },
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnTo: {
          kind: "review",
          snapshot: { ...validReviewSnapshot, puzzleId: "" },
        },
      },
      {
        targetBookId: "book-1",
        targetNodeId: "node-2",
        returnToAnalysis: { gameId: "game-9", moveId: "m1" },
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
