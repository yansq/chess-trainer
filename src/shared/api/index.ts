import { Channel, invoke } from "@tauri-apps/api/core";
import type {
  BackupExport,
  BackupInspection,
  BackupRestoreResult,
  ClientPreferences,
  Game,
  ChessComGame,
  ChessComSyncState,
  GameSource,
  GameImport,
  ReviewVariation,
  GameFilter,
  GamePage,
  Puzzle,
  PuzzleCategory,
  PuzzleListItem,
  Schedule,
  ReviewInput,
  OpeningStat,
  OpponentType,
  LichessExportGame,
  LichessSyncState,
  PositionExplorerQuery,
  PositionExplorerResult,
} from "../types";
export interface EngineVariation {
  rank: number;
  depth: number;
  scoreType: "cp" | "mate";
  scoreValue: number;
  pv: string[];
}
export interface EngineAnalysis {
  fen: string;
  variations: EngineVariation[];
}
export const api = {
  importGames: (games: GameImport[]) =>
    invoke<number>("import_games", { games }),
  listGames: (filter: GameFilter) => invoke<GamePage>("list_games", { filter }),
  gameOffset: (filter: GameFilter, gameId: string) =>
    invoke<number | null>("game_offset", { filter, gameId }),
  getGame: (id: string) => invoke<Game>("get_game", { id }),
  getReviewVariations: (gameId: string) =>
    invoke<ReviewVariation[]>("get_review_variations", { gameId }),
  saveReviewVariations: (gameId: string, variations: ReviewVariation[]) =>
    invoke<void>("save_review_variations", { gameId, variations }),
  deleteReviewVariation: (gameId: string, moveId: string) =>
    invoke<void>("delete_review_variation", { gameId, moveId }),
  saveAnnotation: (gameId: string, moveId: string | null, content: string) =>
    invoke<void>("save_annotation", { gameId, moveId, content }),
  getAnnotations: (gameId: string) =>
    invoke<[string | null, string][]>("get_annotations", { gameId }),
  setReviewed: (id: string, reviewed: boolean) =>
    invoke<void>("set_reviewed", { id, reviewed }),
  nextPuzzleTitle: (gameId: string, category: PuzzleCategory = "opening") =>
    invoke<string>("next_puzzle_title", { gameId, category }),
  getPuzzle: (id: string) => invoke<Puzzle>("get_puzzle", { id }),
  deletePuzzle: (id: string) => invoke<void>("delete_puzzle", { id }),
  savePuzzle: (puzzle: Puzzle) => invoke<string>("save_puzzle", { puzzle }),
  listPuzzles: (due: boolean, category: PuzzleCategory | null = null) =>
    invoke<PuzzleListItem[]>("list_puzzles", { due, category }),
  puzzlePage: (
    category: PuzzleCategory | null,
    limit: number,
    offset: number,
  ) =>
    invoke<{ items: PuzzleListItem[]; total: number }>("puzzle_page", {
      category,
      limit,
      offset,
    }),
  getDueForecast: (boundaries: string[]) =>
    invoke<number[]>("get_due_forecast", { boundaries }),
  getSchedule: (id: string) => invoke<Schedule>("get_schedule", { id }),
  recordReview: (input: ReviewInput) =>
    invoke<void>("record_review", { input }),
  getSetting: (key: string) => invoke<string | null>("get_setting", { key }),
  setSetting: (key: string, value: string) =>
    invoke<void>("set_setting", { key, value }),
  openingStats: (
    color: string | null,
    speed: string | null,
    from: string | null,
    to: string | null,
    opponentType: OpponentType = "human",
    source: GameSource | null = null,
  ) =>
    invoke<OpeningStat[]>("opening_stats", {
      color,
      speed,
      from,
      to,
      opponentType,
      source,
    }),
  chessComTest: (username: string) =>
    invoke<void>("chesscom_test", { username }),
  chessComArchives: (username: string) =>
    invoke<string[]>("chesscom_archives", { username }),
  chessComMonth: (username: string, month: string) =>
    invoke<ChessComGame[]>("chesscom_month", { username, month }),
  importChessComBatch: (
    username: string,
    games: GameImport[],
    checkpoint: ChessComSyncState,
  ) =>
    invoke<ChessComSyncState>("import_chesscom_batch", {
      username,
      games,
      checkpoint,
    }),
  lichessTest: (username: string) => invoke<void>("lichess_test", { username }),
  lichessExportBatch: (username: string, since: number | null, until: number) =>
    invoke<LichessExportGame[]>("lichess_export_batch", {
      username,
      since,
      until,
    }),
  lichessRefreshGames: (ids: string[]) =>
    invoke<LichessExportGame[]>("lichess_refresh_games", { ids }),
  importSyncBatch: (
    username: string,
    games: GameImport[],
    checkpoint: LichessSyncState,
  ) =>
    invoke<LichessSyncState>("import_sync_batch", {
      username,
      games,
      checkpoint,
    }),
  engineAnalyze: (
    path: string,
    fen: string,
    depth: number,
    requestId?: string,
    onUpdate?: (analysis: EngineAnalysis) => void,
    multipv: 1 | 3 = 1,
  ) => {
    const channel = new Channel<EngineAnalysis>(onUpdate);
    return invoke<EngineAnalysis>("engine_analyze", {
      path,
      fen,
      depth,
      requestId: requestId ?? null,
      onUpdate: channel,
      multipv,
    });
  },
  engineStop: (requestId?: string) =>
    invoke<void>("engine_stop", { requestId: requestId ?? null }),
  engineValidate: (path: string) => invoke<void>("engine_validate", { path }),
  saveLichessToken: (username: string, token: string) =>
    invoke<void>("save_lichess_token", { username, token }),
  exportBackup: (preferences: ClientPreferences) =>
    invoke<BackupExport>("export_backup", { preferences }),
  inspectBackup: (rawJson: string) =>
    invoke<BackupInspection>("inspect_backup", { rawJson }),
  importBackup: (rawJson: string) =>
    invoke<BackupRestoreResult>("import_backup", { rawJson }),
  positionExplorer: (query: PositionExplorerQuery) =>
    invoke<PositionExplorerResult>("position_explorer", {
      fen: query.fen,
      color: query.color ?? null,
      opponentType: query.opponentType ?? "human",
      speed: query.speed ?? null,
      source: query.source ?? null,
      limitGames: query.limitGames ?? 10,
    }),
};
