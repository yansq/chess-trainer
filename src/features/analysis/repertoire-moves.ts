import {
  positionKey,
  type Repertoire,
  type RepertoireNode,
} from "../repertoire/model";
import { qualityBadges, type MoveQuality } from "./move-quality";
import type { ReviewMove } from "./review-tree";

export function repertoireMoveKey(fenBefore: string, uci: string): string {
  return `${positionKey(fenBefore)}|${uci}`;
}

export function buildRepertoireMoveIndex(
  books: readonly Repertoire[],
): ReadonlySet<string> {
  const index = new Set<string>();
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
      index.add(repertoireMoveKey(node.fenBefore, node.uci));
    }
  }
  return index;
}

export function isMoveInRepertoire(
  move: Pick<ReviewMove, "fenBefore" | "uci">,
  index: ReadonlySet<string>,
): boolean {
  return index.has(repertoireMoveKey(move.fenBefore, move.uci));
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
