export interface AnalysisReturnTarget {
  gameId: string;
  moveId: string | null;
}

export interface RepertoireJumpState {
  targetBookId: string;
  targetNodeId: string;
  returnToAnalysis: AnalysisReturnTarget;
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

export function parseRepertoireJumpState(
  state: unknown,
): RepertoireJumpState | null {
  if (!isRecord(state)) return null;
  const { targetBookId, targetNodeId, returnToAnalysis } = state;
  if (
    !isNonEmptyString(targetBookId) ||
    !isNonEmptyString(targetNodeId) ||
    !isRecord(returnToAnalysis)
  ) {
    return null;
  }
  const { gameId, moveId } = returnToAnalysis;
  if (!isNonEmptyString(gameId) || !isNullableString(moveId)) {
    return null;
  }
  return {
    targetBookId,
    targetNodeId,
    returnToAnalysis: {
      gameId,
      moveId,
    },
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
