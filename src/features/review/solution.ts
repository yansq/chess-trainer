import { tryMove } from "../../shared/chess/moves";

export interface SolutionStepInfo {
  fen: string;
  san: string;
  uci: string;
}

export interface ReviewBoardPositionInput {
  puzzleFen: string | undefined;
  attemptFen: string | undefined;
  answerShown: boolean;
  solutionStep: number | null;
  solutionSteps: readonly SolutionStepInfo[];
}

export function resolveReviewBoardFen(
  input: ReviewBoardPositionInput,
): string | undefined {
  if (!input.puzzleFen) return undefined;
  if (input.answerShown || input.solutionStep !== null) {
    const step = input.solutionStep ?? 0;
    if (step <= 0) return input.puzzleFen;
    return input.solutionSteps[step - 1]?.fen ?? input.puzzleFen;
  }
  return input.attemptFen ?? input.puzzleFen;
}

export function buildSolutionSteps(
  fen: string | undefined,
  solutionLine: string[] | undefined,
): SolutionStepInfo[] {
  if (!fen || !solutionLine) return [];
  let currentFen = fen;
  const steps: SolutionStepInfo[] = [];
  for (const uci of solutionLine) {
    const played = tryMove(
      currentFen,
      uci.slice(0, 2),
      uci.slice(2, 4),
      uci[4] ?? "q",
    );
    if (!played) break;
    steps.push({ fen: played.fen, san: played.san, uci: played.uci });
    currentFen = played.fen;
  }
  return steps;
}

export function calculateInitialSolutionStep(
  playedMovesCount: number,
  maxSteps: number,
): number {
  return Math.max(0, Math.min(maxSteps, playedMovesCount));
}

export function calculateCompletedSolutionStep(
  playedMoves: readonly string[],
  solutionSteps: readonly SolutionStepInfo[],
): number | null {
  if (playedMoves.length === 0 || playedMoves.length > solutionSteps.length) {
    return null;
  }
  const matchesPrefix = playedMoves.every(
    (uci, index) => solutionSteps[index]?.uci === uci,
  );
  return matchesPrefix ? playedMoves.length : null;
}

export function calculateNextStep(
  currentStep: number | null,
  delta: number,
  maxSteps: number,
): number {
  if (currentStep === null) {
    return delta < 0 ? 0 : Math.max(0, Math.min(maxSteps, delta));
  }
  return Math.max(0, Math.min(maxSteps, currentStep + delta));
}

export function calculateCycledStep(
  currentStep: number | null,
  maxSteps: number,
): number {
  if (maxSteps <= 0) return 0;
  return ((currentStep ?? 0) + 1) % (maxSteps + 1);
}
