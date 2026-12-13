import { currentReviewMove, moveNumber, type ReviewTree } from "./review-tree";

export interface PuzzleOrigin {
  moveId: string | null;
  sourceMoveId: string | null;
  fen: string;
}

export type PuzzleBoardRelation =
  | { kind: "at-origin" }
  | { kind: "recording"; continuation: string; plyCount: number }
  | { kind: "off-origin" };

// Follow node identities rather than ply/FEN: sibling branches can share a ply,
// and a repeated position must not accidentally become a new puzzle origin.
function movesFromOrigin(
  tree: ReviewTree,
  originId: string | null,
): string[] | null {
  const moves: string[] = [];
  let currentId = tree.currentId;
  while (currentId !== originId) {
    if (currentId === null) return null;
    const move = currentReviewMove({ ...tree, currentId });
    if (!move) return null;
    moves.push(move.san);
    currentId = move.parentId;
  }
  return moves.reverse();
}

export function puzzleContinuation(
  tree: ReviewTree,
  originId: string | null,
): string | null {
  const moves = movesFromOrigin(tree, originId);
  return moves ? moves.join(" ") : null;
}

export function puzzleBoardRelation(
  tree: ReviewTree,
  originId: string | null,
): PuzzleBoardRelation {
  if (tree.currentId === originId) return { kind: "at-origin" };
  const moves = movesFromOrigin(tree, originId);
  if (!moves) return { kind: "off-origin" };
  return {
    kind: "recording",
    continuation: moves.join(" "),
    plyCount: moves.length,
  };
}

export function describePuzzleOrigin(
  tree: ReviewTree,
  origin: PuzzleOrigin,
): { positionLabel: string; sideToMoveLabel: string } {
  const sideToMoveLabel =
    origin.fen.split(" ")[1] === "w" ? "白方走" : "黑方走";
  if (origin.moveId === null) {
    return { positionLabel: "开局局面", sideToMoveLabel };
  }
  const move = tree.moves.find((item) => item.id === origin.moveId);
  if (!move) {
    return { positionLabel: "开局局面", sideToMoveLabel };
  }
  const branchSuffix = move.sourceMoveId === null ? "（分支）" : "";
  return {
    positionLabel: `${moveNumber(move)} ${move.san} 后${branchSuffix}`,
    sideToMoveLabel,
  };
}

export function isPuzzleDraftDirty(draft: {
  title: string;
  generatedTitle: string;
  description: string;
  initialDescription: string;
  answers: string;
}): boolean {
  return (
    draft.answers.trim().length > 0 ||
    draft.title.trim() !== draft.generatedTitle.trim() ||
    draft.description !== draft.initialDescription
  );
}
