import {
  positionKey,
  type Repertoire,
  type RepertoireNode,
} from "../repertoire/model";
import { qualityBadges, type MoveQuality } from "./move-quality";
import type { ReviewMove } from "./review-tree";

export interface RepertoireMoveMatch {
  bookId: string;
  bookName: string;
  bookSide: Repertoire["side"];
  nodeId: string;
}

export type RepertoireMoveIndex = ReadonlyMap<
  string,
  readonly RepertoireMoveMatch[]
>;

export function repertoireMoveKey(fenBefore: string, uci: string): string {
  return `${positionKey(fenBefore)}|${uci}`;
}

export function buildRepertoireMoveIndex(
  books: readonly Repertoire[],
): RepertoireMoveIndex {
  const index = new Map<string, RepertoireMoveMatch[]>();
  for (const book of books) {
    const byId = new Map<string, RepertoireNode>();
    for (const node of book.nodes) byId.set(node.id, node);

    const disabledMemo = new Map<string, boolean>();
    const visiting = new Set<string>();

    const isEffectivelyDisabled = (id: string): boolean => {
      const cached = disabledMemo.get(id);
      if (cached !== undefined) return cached;
      if (visiting.has(id)) return false;

      const node = byId.get(id);
      if (!node) return false;
      if (node.disabled) {
        disabledMemo.set(id, true);
        return true;
      }

      visiting.add(id);
      const disabled =
        node.parentId !== null && isEffectivelyDisabled(node.parentId);
      visiting.delete(id);
      disabledMemo.set(id, disabled);
      return disabled;
    };

    for (const node of book.nodes) {
      if (node.uci === "@fen" || isEffectivelyDisabled(node.id)) continue;
      const key = repertoireMoveKey(node.fenBefore, node.uci);
      const matches = index.get(key);
      if (matches) {
        if (matches.some((match) => match.bookId === book.id)) continue;
        matches.push({
          bookId: book.id,
          bookName: book.name,
          bookSide: book.side,
          nodeId: node.id,
        });
      } else {
        index.set(key, [
          {
            bookId: book.id,
            bookName: book.name,
            bookSide: book.side,
            nodeId: node.id,
          },
        ]);
      }
    }
  }
  return index;
}

export function getRepertoireMoveMatches(
  move: Pick<ReviewMove, "fenBefore" | "uci">,
  index: RepertoireMoveIndex,
  preferredSide?: "white" | "black" | null,
): readonly RepertoireMoveMatch[] {
  const matches = index.get(repertoireMoveKey(move.fenBefore, move.uci));
  if (!matches?.length) return [];
  if (!preferredSide || matches.length <= 1) return matches;
  const preferred: RepertoireMoveMatch[] = [];
  const other: RepertoireMoveMatch[] = [];
  for (const match of matches) {
    if (match.bookSide === preferredSide) preferred.push(match);
    else other.push(match);
  }
  return [...preferred, ...other];
}

export function isMoveInRepertoire(
  move: Pick<ReviewMove, "fenBefore" | "uci">,
  index: RepertoireMoveIndex,
): boolean {
  return (index.get(repertoireMoveKey(move.fenBefore, move.uci))?.length ?? 0) > 0;
}

export type MoveListBadge =
  | { kind: "book" }
  | { kind: "quality"; category: keyof typeof qualityBadges };

export function resolveMoveListBadge(input: {
  inRepertoire: boolean;
  quality: MoveQuality | undefined;
  fenAfter: string;
}): MoveListBadge | null {
  if (input.inRepertoire) return { kind: "book" };
  if (
    input.quality?.fen === input.fenAfter &&
    !input.quality.status &&
    input.quality.category
  ) {
    return { kind: "quality", category: input.quality.category };
  }
  return null;
}
