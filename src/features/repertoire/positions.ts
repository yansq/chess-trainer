import { positionKey, type Repertoire, type RepertoireNode } from "./model";

export interface RepertoirePositionMatch {
  bookId: string;
  bookName: string;
  bookSide: Repertoire["side"];
  nodeId: string | null;
}

export type RepertoirePositionIndex = ReadonlyMap<
  string,
  readonly RepertoirePositionMatch[]
>;

function createDisabledChecker(nodes: readonly RepertoireNode[]) {
  const byId = new Map<string, RepertoireNode>();
  for (const node of nodes) byId.set(node.id, node);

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

  return isEffectivelyDisabled;
}

export function buildRepertoirePositionIndex(
  books: readonly Repertoire[],
): RepertoirePositionIndex {
  const index = new Map<string, RepertoirePositionMatch[]>();

  for (const book of books) {
    const isEffectivelyDisabled = createDisabledChecker(book.nodes);
    const nodesWithEnabledChild = new Set<string>();
    for (const node of book.nodes) {
      if (node.parentId !== null && !isEffectivelyDisabled(node.id)) {
        nodesWithEnabledChild.add(node.parentId);
      }
    }

    const perBook = new Map<string, RepertoirePositionMatch>();
    const makeMatch = (nodeId: string | null): RepertoirePositionMatch => ({
      bookId: book.id,
      bookName: book.name,
      bookSide: book.side,
      nodeId,
    });

    perBook.set(positionKey(book.initialFen), makeMatch(null));

    for (const node of book.nodes) {
      if (isEffectivelyDisabled(node.id)) continue;
      const key = positionKey(node.fenAfter);
      const existing = perBook.get(key);
      if (!existing) {
        perBook.set(key, makeMatch(node.id));
      } else if (
        existing.nodeId !== null &&
        !nodesWithEnabledChild.has(existing.nodeId) &&
        nodesWithEnabledChild.has(node.id)
      ) {
        perBook.set(key, makeMatch(node.id));
      }
    }

    for (const [key, match] of perBook) {
      const matches = index.get(key);
      if (matches) matches.push(match);
      else index.set(key, [match]);
    }
  }

  return index;
}

export function getRepertoirePositionMatches(
  fen: string,
  index: RepertoirePositionIndex,
  preferredSide?: "white" | "black" | null,
): readonly RepertoirePositionMatch[] {
  const matches = index.get(positionKey(fen));
  if (!matches?.length) return [];
  if (!preferredSide || matches.length <= 1) return matches;
  const preferred: RepertoirePositionMatch[] = [];
  const other: RepertoirePositionMatch[] = [];
  for (const match of matches) {
    if (match.bookSide === preferredSide) preferred.push(match);
    else other.push(match);
  }
  return [...preferred, ...other];
}
