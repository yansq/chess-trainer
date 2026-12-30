export interface AnalysisReturnTarget {
  kind: "analysis";
  gameId: string;
  moveId: string | null;
}

export interface ReviewAttemptSnapshot {
  fen: string;
  moves: string[];
  san: string;
  complete: boolean;
  correct: boolean;
}

export interface ReviewRestoreState {
  puzzleId: string;
  attempt: ReviewAttemptSnapshot | null;
  answerShown: boolean;
  hadMistake: boolean;
  solutionStep: number | null;
  message: string;
  elapsedMs: number;
}

export interface ReviewReturnTarget {
  kind: "review";
  snapshot: ReviewRestoreState;
}

export type RepertoireReturnTarget = AnalysisReturnTarget | ReviewReturnTarget;

export interface RepertoireJumpState {
  targetBookId: string;
  targetNodeId: string | null;
  returnTo: RepertoireReturnTarget;
}

export interface AnalysisRestoreState {
  restoreMoveId: string | null;
}

export type PuzzleEditReturnTarget = "/puzzles" | "/review";

export interface PuzzleEditReturnState {
  returnTo: PuzzleEditReturnTarget;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNullableNonEmptyString(value: unknown): value is string | null {
  return value === null || isNonEmptyString(value);
}

function parseReviewAttemptSnapshot(
  value: unknown,
): ReviewAttemptSnapshot | null {
  if (!isRecord(value)) return null;
  const { fen, moves, san, complete, correct } = value;
  if (
    !isNonEmptyString(fen) ||
    !Array.isArray(moves) ||
    !moves.every((move) => isNonEmptyString(move)) ||
    typeof san !== "string" ||
    typeof complete !== "boolean" ||
    typeof correct !== "boolean"
  ) {
    return null;
  }
  return {
    fen,
    moves: [...moves],
    san,
    complete,
    correct,
  };
}

export function parseReviewRestoreState(
  state: unknown,
): ReviewRestoreState | null {
  if (!isRecord(state)) return null;
  const {
    puzzleId,
    attempt,
    answerShown,
    hadMistake,
    solutionStep,
    message,
    elapsedMs,
  } = state;

  if (
    !isNonEmptyString(puzzleId) ||
    typeof answerShown !== "boolean" ||
    typeof hadMistake !== "boolean" ||
    (solutionStep !== null &&
      (typeof solutionStep !== "number" ||
        !Number.isSafeInteger(solutionStep) ||
        solutionStep < 0)) ||
    typeof message !== "string" ||
    typeof elapsedMs !== "number" ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0
  ) {
    return null;
  }

  let parsedAttempt: ReviewAttemptSnapshot | null = null;
  if (attempt !== null) {
    parsedAttempt = parseReviewAttemptSnapshot(attempt);
    if (!parsedAttempt) return null;
  }

  return {
    puzzleId,
    attempt: parsedAttempt,
    answerShown,
    hadMistake,
    solutionStep,
    message,
    elapsedMs,
  };
}

function parseRepertoireReturnTarget(
  value: unknown,
): RepertoireReturnTarget | null {
  if (!isRecord(value)) return null;
  if (value.kind === "analysis") {
    const { gameId, moveId } = value;
    if (!isNonEmptyString(gameId) || !isNullableString(moveId)) {
      return null;
    }
    return {
      kind: "analysis",
      gameId,
      moveId,
    };
  }
  if (value.kind === "review") {
    const snapshot = parseReviewRestoreState(value.snapshot);
    if (!snapshot) return null;
    return {
      kind: "review",
      snapshot,
    };
  }
  return null;
}

export function parseRepertoireJumpState(
  state: unknown,
): RepertoireJumpState | null {
  if (!isRecord(state)) return null;
  const { targetBookId, targetNodeId, returnTo } = state;
  if (
    !isNonEmptyString(targetBookId) ||
    !isNullableNonEmptyString(targetNodeId)
  ) {
    return null;
  }
  const parsedReturnTo = parseRepertoireReturnTarget(returnTo);
  if (!parsedReturnTo) {
    return null;
  }
  return {
    targetBookId,
    targetNodeId,
    returnTo: parsedReturnTo,
  };
}

export function parseAnalysisRestoreState(
  state: unknown,
): AnalysisRestoreState | null {
  if (!isRecord(state)) return null;
  const { restoreMoveId } = state;
  if (!isNullableString(restoreMoveId)) {
    return null;
  }
  return { restoreMoveId };
}

export function parsePuzzleEditReturnState(
  state: unknown,
): PuzzleEditReturnState | null {
  if (!isRecord(state)) return null;
  const { returnTo } = state;
  if (returnTo === "/puzzles" || returnTo === "/review") {
    return { returnTo };
  }
  return null;
}
