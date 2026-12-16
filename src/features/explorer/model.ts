import { api } from "../../shared/api";
import type {
  GameSource,
  OpponentType,
  PositionExplorerGame,
  PositionExplorerQuery,
  PositionExplorerResult,
} from "../../shared/types";
import { positionKey } from "../repertoire/model";

export type ExplorerColorFilter = "all" | "white" | "black";

export type ExplorerSpeedFilter =
  | "all"
  | "bullet"
  | "blitz"
  | "rapid"
  | "classical"
  | "correspondence";

export interface ExplorerFilter {
  color: ExplorerColorFilter;
  opponentType: OpponentType;
  speed: ExplorerSpeedFilter;
  source: GameSource | null;
}

export type ExplorerRequestState =
  | {
      kind: "loading";
      key: string;
      previous: PositionExplorerResult | null;
    }
  | {
      kind: "ready";
      key: string;
      data: PositionExplorerResult;
    }
  | {
      kind: "error";
      key: string;
      message: string;
      previous: PositionExplorerResult | null;
    };

export interface WdlBarSegments {
  winWidth: number;
  drawWidth: number;
  lossWidth: number;
  drawX: number;
  lossX: number;
}

export interface OpponentInfo {
  opponent: string;
  outcome: "win" | "draw" | "loss" | "unknown";
  outcomeLabel: "胜" | "和" | "负" | "—";
}

export interface ParsedUciMove {
  from: string;
  to: string;
  promotion?: string;
}

export function defaultExplorerFilter(
  defaultColor?: "white" | "black" | null,
): ExplorerFilter {
  return {
    color: defaultColor ?? "all",
    opponentType: "human",
    speed: "all",
    source: null,
  };
}

export function toPositionExplorerQuery(
  fen: string,
  filter: ExplorerFilter,
  limitGames = 10,
): PositionExplorerQuery {
  return {
    fen,
    color: filter.color === "all" ? null : filter.color,
    opponentType: filter.opponentType,
    speed: filter.speed === "all" ? null : filter.speed,
    source: filter.source,
    limitGames,
  };
}

export function explorerQueryKey(query: PositionExplorerQuery): string {
  const normalizedFen = positionKey(query.fen.trim());
  return [
    normalizedFen,
    query.color ?? "all",
    query.opponentType ?? "human",
    query.speed ?? "all",
    query.source ?? "all",
    String(query.limitGames ?? 10),
  ].join("|");
}

export function wdlBarSegments(
  wins: number,
  draws: number,
  losses: number,
): WdlBarSegments {
  const w = Math.max(0, wins);
  const d = Math.max(0, draws);
  const l = Math.max(0, losses);
  const total = w + d + l;
  if (total <= 0) {
    return {
      winWidth: 0,
      drawWidth: 0,
      lossWidth: 0,
      drawX: 0,
      lossX: 0,
    };
  }
  const winWidth = (w / total) * 100;
  const drawWidth = (d / total) * 100;
  const lossWidth = Math.max(0, 100 - winWidth - drawWidth);
  return {
    winWidth,
    drawWidth,
    lossWidth,
    drawX: winWidth,
    lossX: winWidth + drawWidth,
  };
}

export function formatScorePercent(scoreRate: number): string {
  if (!Number.isFinite(scoreRate)) return "0%";
  const percent = Math.round(scoreRate * 1000) / 10;
  return `${Number.isInteger(percent) ? percent.toFixed(0) : percent.toFixed(1)}%`;
}

export function opponentInfo(game: PositionExplorerGame): OpponentInfo {
  if (game.userColor === null) {
    const opponent = `${game.whitePlayer} vs ${game.blackPlayer}`;
    if (game.result === "draw") {
      return { opponent, outcome: "draw", outcomeLabel: "和" };
    }
    return { opponent, outcome: "unknown", outcomeLabel: "—" };
  }

  const opponent =
    game.userColor === "white" ? game.blackPlayer : game.whitePlayer;

  if (game.result === "draw") {
    return { opponent, outcome: "draw", outcomeLabel: "和" };
  }
  if (game.result === "unknown") {
    return { opponent, outcome: "unknown", outcomeLabel: "—" };
  }
  const won = game.result === game.userColor;
  return {
    opponent,
    outcome: won ? "win" : "loss",
    outcomeLabel: won ? "胜" : "负",
  };
}

export function parseUciMove(uci: string): ParsedUciMove | null {
  const normalized = uci.trim().toLowerCase();
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(normalized)) {
    return null;
  }
  const from = normalized.slice(0, 2);
  const to = normalized.slice(2, 4);
  const promotion = normalized.length === 5 ? normalized[4] : undefined;
  return promotion ? { from, to, promotion } : { from, to };
}

export function startPositionExplorerQuery(
  query: PositionExplorerQuery,
  onChange: (state: ExplorerRequestState) => void,
  previous: PositionExplorerResult | null = null,
  fetcher: (
    query: PositionExplorerQuery,
  ) => Promise<PositionExplorerResult> = api.positionExplorer,
): () => void {
  const key = explorerQueryKey(query);
  let active = true;
  onChange({ kind: "loading", key, previous });

  void fetcher(query)
    .then((data) => {
      if (!active) return;
      onChange({ kind: "ready", key, data });
    })
    .catch((error: unknown) => {
      if (!active) return;
      onChange({
        kind: "error",
        key,
        message: error instanceof Error ? error.message : String(error),
        previous,
      });
    });

  return () => {
    active = false;
  };
}
