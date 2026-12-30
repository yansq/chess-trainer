import type { ReviewRestoreState } from "../../shared/navigation";
import type { Puzzle } from "../../shared/types";
import { buildSolutionSteps } from "./solution";

export function applyReviewRestore(
  queue: readonly Puzzle[],
  restore: ReviewRestoreState | null,
): { queue: Puzzle[]; restored: ReviewRestoreState | null } {
  if (!restore) {
    return { queue: [...queue], restored: null };
  }
  const index = queue.findIndex((puzzle) => puzzle.id === restore.puzzleId);
  if (index === -1) {
    return { queue: [...queue], restored: null };
  }
  const target = queue[index];
  const reordered =
    index === 0
      ? [...queue]
      : [target, ...queue.slice(0, index), ...queue.slice(index + 1)];
  const maxSteps = buildSolutionSteps(target.fen, target.solutionLine).length;
  const clampedStep =
    restore.solutionStep === null
      ? null
      : Math.max(0, Math.min(maxSteps, restore.solutionStep));
  return {
    queue: reordered,
    restored: {
      ...restore,
      solutionStep: clampedStep,
    },
  };
}
