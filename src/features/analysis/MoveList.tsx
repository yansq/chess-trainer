import {
  Box,
  Button,
  Card,
  ContextMenu,
  DropdownMenu,
  Flex,
  Grid,
} from "@radix-ui/themes";
import { Fragment, memo, useEffect, useMemo, useRef } from "react";
import { BookOpen, FileText } from "lucide-react";
import { moveNumber, type ReviewMove, type ReviewTree } from "./review-tree";

import { qualityBadges, type MoveQuality } from "./move-quality";
import {
  getRepertoireMoveMatches,
  resolveMoveListBadge,
  type MoveListBadge,
  type RepertoireMoveIndex,
  type RepertoireMoveMatch,
} from "./repertoire-moves";

const EMPTY_REPERTOIRE_MOVES: RepertoireMoveIndex = new Map();

function renderMoveBadge(
  moveBadge: MoveListBadge,
  options: {
    move: ReviewMove;
    matches: readonly RepertoireMoveMatch[];
    deleting: boolean;
    onOpenRepertoire?: (match: RepertoireMoveMatch, move: ReviewMove) => void;
  },
) {
  switch (moveBadge.kind) {
    case "book": {
      const { move, matches, deleting, onOpenRepertoire } = options;
      const badgeClass =
        "inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-book-badge px-0.5 text-eyebrow font-bold leading-none text-quality-ink";
      const icon = (
        <BookOpen className="size-2.5" strokeWidth={2.5} aria-hidden="true" />
      );
      if (onOpenRepertoire && matches.length === 1) {
        const match = matches[0];
        const label = `在开局库「${match.bookName}」中查看`;
        return (
          <button
            type="button"
            disabled={deleting}
            data-badge="book"
            title={label}
            aria-label={label}
            onClick={() => onOpenRepertoire(match, move)}
            className={`${badgeClass} cursor-pointer transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50`}
          >
            {icon}
          </button>
        );
      }
      if (onOpenRepertoire && matches.length > 1) {
        return (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <button
                type="button"
                disabled={deleting}
                data-badge="book"
                title={`在 ${matches.length} 个开局库中查看`}
                aria-label={`选择开局库查看（共 ${matches.length} 个）`}
                className={`${badgeClass} cursor-pointer transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {icon}
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content size="1" align="end">
              <DropdownMenu.Label>在开局库中查看</DropdownMenu.Label>
              {matches.map((match) => (
                <DropdownMenu.Item
                  key={match.bookId}
                  onSelect={() => onOpenRepertoire(match, move)}
                >
                  {match.bookName} ·{" "}
                  {match.bookSide === "white" ? "执白" : "执黑"}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        );
      }
      return (
        <span
          role="img"
          data-badge="book"
          title="开局库招法"
          aria-label="开局库招法"
          className={badgeClass}
        >
          {icon}
        </span>
      );
    }
    case "quality": {
      const badge = qualityBadges[moveBadge.category];
      return (
        <span
          className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-0.5 text-eyebrow font-bold leading-none ${badge.color}`}
          data-category={moveBadge.category}
          title={`${moveBadge.category} · ${badge.label}`}
          aria-label={badge.label}
        >
          {badge.symbol}
        </span>
      );
    }
    default: {
      const _exhaustive: never = moveBadge;
      return _exhaustive;
    }
  }
}

type Props = {
  tree: ReviewTree;
  analysisStatus?: string;
  onRetry?: () => void;
  qualities?: Record<string, MoveQuality>;
  notes?: Record<string, string>;
  repertoireMoves?: RepertoireMoveIndex;
  userColor?: "white" | "black" | null;
  onOpenRepertoire?: (match: RepertoireMoveMatch, move: ReviewMove) => void;
  onSelect: (id: string | null) => void;
  onMainline: () => void;
  onDelete: (id: string) => void;
  deleting?: boolean;
};

export default memo(function MoveList({
  tree,
  qualities = {},
  notes = {},
  repertoireMoves = EMPTY_REPERTOIRE_MOVES,
  userColor,
  onOpenRepertoire,
  analysisStatus,
  onRetry,
  onSelect,
  onMainline,
  onDelete,
  deleting = false,
}: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const selected = selectedRef.current;
    if (!list || !selected) return;
    const box = list.getBoundingClientRect();
    const item = selected.getBoundingClientRect();
    if (item.top < box.top) list.scrollTop -= box.top - item.top;
    else if (item.bottom > box.bottom)
      list.scrollTop += item.bottom - box.bottom;
  }, [tree.currentId]);

  const { children, hasBranches } = useMemo(() => {
    const map = new Map<string | null, ReviewMove[]>();
    let branches = false;
    for (const move of tree.moves) {
      if (move.sourceMoveId === null) branches = true;
      const siblings = map.get(move.parentId) ?? [];
      siblings.push(move);
      map.set(move.parentId, siblings);
    }
    return { children: map, hasBranches: branches };
  }, [tree.moves]);
  function button(
    move: ReviewMove | undefined,
    compact = false,
    numbered = false,
  ) {
    if (!move) return <span />;
    const matches = getRepertoireMoveMatches(move, repertoireMoves, userColor);
    const moveBadge = resolveMoveListBadge({
      inRepertoire: matches.length > 0,
      quality: qualities[move.id],
      fenAfter: move.fenAfter,
    });
    const moveButton = (
      <Button
        disabled={deleting}
        size="1"
        variant={tree.currentId === move.id ? "soft" : "ghost"}
        color="gray"
        ref={tree.currentId === move.id ? selectedRef : undefined}
        className={
          compact
            ? "m-0 box-border inline-flex h-auto w-auto min-w-0 shrink-0 justify-start gap-1 px-1 py-0 align-baseline font-normal"
            : "m-0 box-border h-6 min-w-0 flex-1 justify-start px-2 py-0 font-normal"
        }
        onClick={() => onSelect(move.id)}
        aria-label={`${move.sourceMoveId ? "主线" : "分支"} ${moveNumber(move)} ${move.san}`}
        aria-current={tree.currentId === move.id ? "step" : undefined}
      >
        {(numbered || move.fenBefore.split(" ")[1] === "w") && (
          <small
            className={`text-move-number ${compact ? "m-0 text-inherit-size" : "w-6 shrink-0 text-left"}`}
          >
            {moveNumber(move)}
          </small>
        )}
        <span
          className={
            compact ? "shrink-0 text-left" : "min-w-0 flex-1 truncate text-left"
          }
          title={move.san}
        >
          {move.san}
        </span>
        {notes[move.id]?.trim() && (
          <span
            role="img"
            aria-label="有招法笔记"
            title="有招法笔记"
            className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-note-badge px-0.5 text-eyebrow font-bold leading-none text-quality-ink"
          >
            <FileText
              className="size-2.5"
              strokeWidth={2.5}
              aria-hidden="true"
            />
          </span>
        )}
      </Button>
    );
    const badgeSlot = (!compact || moveBadge) && (
      <span
        className={
          compact
            ? "inline-flex h-4 w-4 shrink-0 items-center justify-center"
            : "inline-flex h-4 w-5 shrink-0 items-center justify-center"
        }
        data-quality-slot
      >
        {moveBadge &&
          renderMoveBadge(moveBadge, {
            move,
            matches,
            deleting,
            onOpenRepertoire,
          })}
      </span>
    );
    const moveItem = compact ? (
      <span className="inline-flex items-center gap-0.5 align-baseline">
        {moveButton}
        {badgeSlot}
      </span>
    ) : (
      <div className="flex h-6 min-w-0 items-center gap-0.5">
        {moveButton}
        {badgeSlot}
      </div>
    );
    if (move.sourceMoveId !== null) return moveItem;
    return (
      <ContextMenu.Root>
        <ContextMenu.Trigger>{moveItem}</ContextMenu.Trigger>
        <ContextMenu.Content size="1">
          <ContextMenu.Label>包含后续招法和笔记</ContextMenu.Label>
          <ContextMenu.Item
            color="red"
            disabled={deleting}
            onSelect={() => onDelete(move.id)}
          >
            删除分支
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Root>
    );
  }
  function variation(first: ReviewMove) {
    const moves = [];
    let move: ReviewMove | undefined = first;
    let numbered = true;
    while (move) {
      const siblings = children.get(move.parentId) ?? [];
      const alternatives = siblings[0]?.id === move.id ? siblings.slice(1) : [];
      moves.push(
        <Fragment key={move.id}>
          {moves.length > 0 && " "}
          {button(move, true, numbered)}
          {alternatives.map((alternative) => (
            <Fragment key={alternative.id}> {variation(alternative)}</Fragment>
          ))}
        </Fragment>,
      );
      numbered = alternatives.length > 0;
      move = children.get(move.id)?.[0];
    }
    return <span className="text-engine-muted">({moves})</span>;
  }
  function line(first: ReviewMove) {
    const rows = [];
    let move: ReviewMove | undefined = first;
    while (move) {
      const white: ReviewMove | undefined =
        move.fenBefore.split(" ")[1] === "w" ? move : undefined;
      const blackCandidate: ReviewMove | undefined = white
        ? children.get(white.id)?.[0]
        : move;
      const black: ReviewMove | undefined =
        white?.sourceMoveId && blackCandidate?.sourceMoveId === null
          ? undefined
          : blackCandidate;
      const rowMoves = [white, black].filter(
        (node): node is ReviewMove => !!node,
      );
      const branches = rowMoves.flatMap((node) => {
        const siblings = children.get(node.parentId) ?? [];
        return siblings[0]?.id === node.id ? siblings.slice(1) : [];
      });
      rows.push(
        <Fragment key={move.id}>
          {button(white)}
          {button(black)}
          {branches.length > 0 && (
            <Box className="cv-row col-span-full min-w-0 px-2 pb-0.75 text-xs leading-answer">
              {branches.map((branch) => (
                <Fragment key={branch.id}>{variation(branch)} </Fragment>
              ))}
            </Box>
          )}
        </Fragment>,
      );
      const last: ReviewMove = (black ?? white)!;
      move = children.get(last.id)?.[0];
      if (last.sourceMoveId && move?.sourceMoveId === null) {
        rows.push(
          <Box
            className="cv-row col-span-full min-w-0 px-2 pb-0.75 text-xs leading-answer"
            key={move.id}
          >
            {variation(move)}
          </Box>,
        );
        break;
      }
    }
    return (
      <Grid gap="1" className="grid-cols-2">
        {rows}
      </Grid>
    );
  }
  const first = children.get(null)?.[0];
  return (
    <Card className="flex min-h-0 flex-1 flex-col overflow-hidden p-0">
      <Flex
        align="center"
        justify="between"
        px="3"
        gap="2"
        className="section-title shrink-0 border-b border-panel-edge py-3 text-body-sm font-bold [&_span]:ml-1.75 [&_span]:text-xs [&_span]:font-normal [&_span]:text-caption-ink"
      >
        <Box className="min-w-0 truncate" title={analysisStatus}>
          招法{" "}
          <span
            title={
              hasBranches
                ? "分支招法自动保存，重新打开对局可继续复盘"
                : undefined
            }
          >
            {analysisStatus ?? (hasBranches ? "主线与试走分支" : "主线")}
          </span>
        </Box>
        {onRetry && (
          <Button
            size="1"
            variant="soft"
            className="shrink-0"
            onClick={onRetry}
          >
            重试
          </Button>
        )}
        {hasBranches && (
          <Button
            size="1"
            variant="soft"
            disabled={deleting}
            onClick={onMainline}
          >
            返回主线
          </Button>
        )}
      </Flex>
      <Box
        className="relative min-h-0 flex-1 overflow-auto overscroll-contain p-2"
        ref={listRef}
      >
        <Button
          size="1"
          variant={tree.currentId === null ? "soft" : "ghost"}
          color="gray"
          ref={tree.currentId === null ? selectedRef : undefined}
          className="m-0 mb-1 box-border h-6 w-full justify-start px-2 py-0 font-normal"
          onClick={() => onSelect(null)}
        >
          初始局面
        </Button>
        {first && line(first)}
      </Box>
    </Card>
  );
});
