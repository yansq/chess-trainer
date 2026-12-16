import { Box, Flex, Text } from "@radix-ui/themes";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  OpponentType,
  PositionExplorerGame,
  PositionExplorerResult,
} from "../../shared/types";
import { Select } from "../../shared/ui/select";
import { positionKey } from "../repertoire/model";
import {
  defaultExplorerFilter,
  explorerQueryKey,
  formatScorePercent,
  opponentInfo,
  startPositionExplorerQuery,
  toPositionExplorerQuery,
  wdlBarSegments,
  type ExplorerColorFilter,
  type ExplorerFilter,
  type ExplorerRequestState,
  type ExplorerSpeedFilter,
  type OpponentInfo,
} from "./model";

export interface PositionExplorerProps {
  fen: string;
  defaultColor?: "white" | "black" | null;
  filterScopeKey?: string;
  repertoireUcis?: ReadonlySet<string>;
  currentGameId?: string | null;
  active?: boolean;
  disabled?: boolean;
  onPlayMove: (uci: string) => void;
  onOpenGame: (game: PositionExplorerGame) => void;
}

const COLOR_OPTIONS: readonly { value: ExplorerColorFilter; label: string }[] =
  [
    { value: "all", label: "全部" },
    { value: "white", label: "执白" },
    { value: "black", label: "执黑" },
  ];

const OPPONENT_OPTIONS: readonly { value: OpponentType; label: string }[] = [
  { value: "human", label: "真人" },
  { value: "all", label: "全部" },
  { value: "bot", label: "Bot" },
];

const SPEED_OPTIONS: readonly { value: ExplorerSpeedFilter; label: string }[] =
  [
    { value: "all", label: "全部时限" },
    { value: "bullet", label: "Bullet" },
    { value: "blitz", label: "Blitz" },
    { value: "rapid", label: "Rapid" },
    { value: "classical", label: "Classical" },
    { value: "correspondence", label: "通信棋" },
  ];

const SPEED_LABELS: Record<string, string> = {
  bullet: "Bullet",
  blitz: "Blitz",
  rapid: "Rapid",
  classical: "Classical",
  correspondence: "通信棋",
};

const OUTCOME_BADGE_CLASS: Record<OpponentInfo["outcome"], string> = {
  win: "bg-result-win text-result-win-ink",
  draw: "bg-result-draw text-result-draw-ink",
  loss: "bg-result-loss text-result-loss-ink",
  unknown: "bg-secondary text-muted",
};

function WdlBar({
  wins,
  draws,
  losses,
  title,
}: {
  wins: number;
  draws: number;
  losses: number;
  title?: string;
}) {
  const segments = wdlBarSegments(wins, draws, losses);
  return (
    <svg
      viewBox="0 0 100 6"
      preserveAspectRatio="none"
      className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
      aria-hidden="true"
    >
      {title && <title>{title}</title>}
      {segments.winWidth > 0 && (
        <rect
          x={0}
          y={0}
          width={segments.winWidth}
          height={6}
          className="fill-explorer-win"
        />
      )}
      {segments.drawWidth > 0 && (
        <rect
          x={segments.drawX}
          y={0}
          width={segments.drawWidth}
          height={6}
          className="fill-explorer-draw"
        />
      )}
      {segments.lossWidth > 0 && (
        <rect
          x={segments.lossX}
          y={0}
          width={segments.lossWidth}
          height={6}
          className="fill-explorer-loss"
        />
      )}
    </svg>
  );
}

export default function PositionExplorer({
  fen,
  defaultColor,
  filterScopeKey,
  repertoireUcis,
  currentGameId,
  active = true,
  disabled = false,
  onPlayMove,
  onOpenGame,
}: PositionExplorerProps) {
  const [filterState, setFilterState] = useState<{
    scopeKey: string | undefined;
    color: ExplorerColorFilter | null;
    opponentType: OpponentType;
    speed: ExplorerSpeedFilter;
    source: ExplorerFilter["source"];
  }>(() => {
    const initial = defaultExplorerFilter(defaultColor);
    return {
      scopeKey: filterScopeKey,
      color: null,
      opponentType: initial.opponentType,
      speed: initial.speed,
      source: initial.source,
    };
  });

  const filter: ExplorerFilter = useMemo(() => {
    const color =
      filterState.scopeKey === filterScopeKey && filterState.color !== null
        ? filterState.color
        : (defaultColor ?? "all");
    return {
      color,
      opponentType: filterState.opponentType,
      speed: filterState.speed,
      source: filterState.source,
    };
  }, [filterState, filterScopeKey, defaultColor]);

  function updateFilter(patch: Partial<ExplorerFilter>) {
    setFilterState((previous) => ({
      scopeKey: filterScopeKey,
      color:
        patch.color !== undefined
          ? patch.color
          : previous.scopeKey === filterScopeKey
            ? previous.color
            : null,
      opponentType: patch.opponentType ?? previous.opponentType,
      speed: patch.speed ?? previous.speed,
      source: patch.source !== undefined ? patch.source : previous.source,
    }));
  }

  const query = useMemo(
    () => toPositionExplorerQuery(fen, filter),
    [fen, filter],
  );
  const queryKey = useMemo(() => explorerQueryKey(query), [query]);
  const fenKey = useMemo(() => positionKey(fen.trim()), [fen]);

  const [requestState, setRequestState] = useState<ExplorerRequestState | null>(
    null,
  );
  const stateRef = useRef<{
    requestState: ExplorerRequestState | null;
    fenKey: string;
  }>({
    requestState: null,
    fenKey,
  });

  useEffect(() => {
    if (!active) return;
    const prevSnapshot = stateRef.current;
    if (
      prevSnapshot.requestState?.kind === "ready" &&
      prevSnapshot.requestState.key === queryKey
    ) {
      return;
    }

    let previousData: PositionExplorerResult | null = null;
    if (prevSnapshot.fenKey === fenKey && prevSnapshot.requestState) {
      previousData =
        prevSnapshot.requestState.kind === "ready"
          ? prevSnapshot.requestState.data
          : prevSnapshot.requestState.previous;
    }

    return startPositionExplorerQuery(
      query,
      (nextState) => {
        stateRef.current = { requestState: nextState, fenKey };
        setRequestState(nextState);
      },
      previousData,
    );
  }, [active, query, queryKey, fenKey]);

  const currentState =
    requestState && requestState.key === queryKey ? requestState : null;
  const displayData = currentState
    ? currentState.kind === "ready"
      ? currentState.data
      : currentState.previous
    : null;
  const isLoading = !currentState || currentState.kind === "loading";

  return (
    <Flex direction="column" className="min-h-0 flex-1 overflow-hidden">
      <Flex
        wrap="wrap"
        align="center"
        gap="2"
        px="3"
        py="2"
        className="shrink-0 border-b border-panel-edge"
      >
        <Select<ExplorerColorFilter>
          size="1"
          label="执棋颜色"
          value={filter.color}
          options={COLOR_OPTIONS}
          onValueChange={(color) => updateFilter({ color })}
        />
        <Select<OpponentType>
          size="1"
          label="对手类型"
          value={filter.opponentType}
          options={OPPONENT_OPTIONS}
          onValueChange={(opponentType) => updateFilter({ opponentType })}
        />
        <Select<ExplorerSpeedFilter>
          size="1"
          label="对局时限"
          value={filter.speed}
          options={SPEED_OPTIONS}
          onValueChange={(speed) => updateFilter({ speed })}
        />
      </Flex>

      <Box className="min-h-0 flex-1 overflow-auto overscroll-contain">
        {currentState?.kind === "error" && (
          <Box
            role="alert"
            px="3"
            py="2"
            className="border-b border-panel-edge text-body-sm text-danger"
          >
            实战库加载失败：{currentState.message}
          </Box>
        )}

        {!displayData && isLoading && (
          <Box px="3" py="4">
            <Text size="2" color="gray">
              正在检索实战对局…
            </Text>
          </Box>
        )}

        {displayData && (
          <>
            <Box px="3" py="2" className="border-b border-panel-edge">
              <Flex align="center" justify="between" gap="2" mb="1">
                <span className="text-caption font-medium tabular-nums text-move">
                  共 {displayData.total} 局 · {displayData.wins}胜{" "}
                  {displayData.draws}和 {displayData.losses}负
                </span>
                {isLoading && (
                  <span className="text-micro text-muted">更新中…</span>
                )}
              </Flex>
              <WdlBar
                wins={displayData.wins}
                draws={displayData.draws}
                losses={displayData.losses}
                title={`${displayData.wins}胜 ${displayData.draws}和 ${displayData.losses}负`}
              />
            </Box>

            {displayData.total === 0 && displayData.moves.length === 0 ? (
              <Box px="3" py="4">
                <Text size="2" color="gray">
                  当前筛选下暂无本人实战对局经过此局面。
                </Text>
              </Box>
            ) : (
              <>
                {displayData.moves.length > 0 && (
                  <Box className="border-b border-panel-edge">
                    <Box
                      px="3"
                      py="1"
                      className="bg-table-head text-micro font-semibold text-eyebrow-ink"
                    >
                      候选招法
                    </Box>
                    <ul
                      className="m-0 list-none divide-y divide-table-edge p-0"
                      aria-label="实战候选招法"
                    >
                      {displayData.moves.map((move) => {
                        const inBook = repertoireUcis?.has(move.uci) ?? false;
                        return (
                          <li key={move.uci}>
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => onPlayMove(move.uci)}
                              aria-label={`走招法 ${move.san}，共 ${move.total} 局，得分率 ${formatScorePercent(move.scoreRate)}`}
                              title={`${move.san} · ${move.wins}胜 ${move.draws}和 ${move.losses}负`}
                              className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-table-hover focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <span className="flex min-w-16 shrink-0 items-center gap-1">
                                <span className="font-semibold tabular-nums text-move text-body-sm">
                                  {move.san}
                                </span>
                                {inBook && (
                                  <span className="rounded-control-sm bg-book-badge px-1 py-0.5 text-micro leading-none font-medium text-quality-ink">
                                    库内
                                  </span>
                                )}
                              </span>
                              <span className="w-12 shrink-0 text-right text-caption tabular-nums text-muted">
                                {move.total} 局
                              </span>
                              <span className="min-w-10 flex-1">
                                <WdlBar
                                  wins={move.wins}
                                  draws={move.draws}
                                  losses={move.losses}
                                />
                              </span>
                              <span className="w-11 shrink-0 text-right text-caption font-medium tabular-nums text-move">
                                {formatScorePercent(move.scoreRate)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </Box>
                )}

                {displayData.games.length > 0 && (
                  <Box>
                    <Box
                      px="3"
                      py="1"
                      className="bg-table-head text-micro font-semibold text-eyebrow-ink"
                    >
                      近期实战对局
                    </Box>
                    <ul
                      className="m-0 list-none divide-y divide-table-edge p-0"
                      aria-label="近期实战对局"
                    >
                      {displayData.games.map((game) => {
                        const info = opponentInfo(game);
                        const isCurrent =
                          currentGameId != null &&
                          game.gameId === currentGameId;
                        const speedText = game.speed
                          ? (SPEED_LABELS[game.speed] ?? game.speed)
                          : null;
                        return (
                          <li key={game.moveId}>
                            <button
                              type="button"
                              disabled={isCurrent || disabled}
                              onClick={() => {
                                if (!isCurrent) onOpenGame(game);
                              }}
                              className="flex w-full cursor-pointer flex-col gap-1 px-3 py-2 text-left transition-colors hover:bg-table-hover focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-default disabled:opacity-75 disabled:hover:bg-transparent"
                            >
                              <Flex
                                align="center"
                                justify="between"
                                gap="2"
                                className="w-full min-w-0"
                              >
                                <span className="min-w-0 truncate text-body-sm font-medium text-move">
                                  {info.opponent}
                                </span>
                                <Flex
                                  align="center"
                                  gap="1"
                                  className="shrink-0"
                                >
                                  {isCurrent && (
                                    <span className="rounded-control-sm bg-selected px-1.5 py-0.5 text-micro font-medium text-selected-ink">
                                      当前对局
                                    </span>
                                  )}
                                  <span
                                    className={`rounded-control-sm px-1.5 py-0.5 text-micro font-semibold ${OUTCOME_BADGE_CLASS[info.outcome]}`}
                                  >
                                    {info.outcomeLabel}
                                  </span>
                                </Flex>
                              </Flex>
                              <Flex
                                align="center"
                                justify="between"
                                gap="2"
                                className="w-full min-w-0 text-caption text-muted"
                              >
                                <span className="truncate">
                                  {game.playedAt?.slice(0, 10) ?? "未知日期"}
                                  {speedText ? ` · ${speedText}` : ""}
                                </span>
                                <span className="shrink-0 font-chess-mono font-medium text-move">
                                  {game.playedMoveSan}
                                </span>
                              </Flex>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </Box>
                )}
              </>
            )}
          </>
        )}
      </Box>
    </Flex>
  );
}
