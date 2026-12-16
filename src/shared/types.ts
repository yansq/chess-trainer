export type GameSource = "local" | "lichess" | "chesscom";
export const GAME_SOURCES = [
  { value: "lichess", label: "Lichess" },
  { value: "chesscom", label: "Chess" },
  { value: "local", label: "PGN 导入" },
] as const;
export function gameSourceLabel(source: string): string {
  return GAME_SOURCES.find((item) => item.value === source)?.label ?? source;
}
export interface ChessComGame {
  url: string;
  pgn: string;
  rules: string;
  time_class: string;
  time_control: string;
  end_time: number;
  rated: boolean;
  white: { username: string; result: string };
  black: { username: string; result: string };
}
export interface ChessComSyncState {
  completedMonths: string[];
  pending: string[] | null;
  read: number;
  added: number;
}

export interface Move {
  id: string;
  gameId: string;
  ply: number;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
}
export interface ReviewVariation extends Omit<Move, "gameId"> {
  parentId: string | null;
}
export interface Game {
  id: string;
  source: string;
  externalGameId: string | null;
  whitePlayer: string;
  blackPlayer: string;
  userColor: "white" | "black" | null;
  result: "white" | "black" | "draw" | "unknown";
  playedAt: string | null;
  timeControl: string | null;
  speed: string | null;
  rated: boolean | null;
  eco: string | null;
  openingName: string | null;
  pgn: string;
  reviewStatus: boolean;
  isBot: boolean;
  isOwnGame: boolean;
  moves: Move[];
}
export type GameImport = Omit<Game, "isBot">;
export type OpponentType = "human" | "bot" | "all";
export interface LichessExportGame {
  id: string;
  createdAt: number;
  pgn: string;
  status: string;
}
export interface LichessSyncState {
  completedThrough: number | null;
  pending: {
    since: number | null;
    until: number;
    upperBound: number;
  } | null;
  read: number;
  added: number;
  unfinishedIds: string[];
}
export interface GameFilter {
  opponentType: OpponentType;
  source?: GameSource | null;
  color: string | null;
  result: string | null;
  speed: string | null;
  reviewed: boolean | null;
  opening: string | null;
  limit: number;
  offset: number;
}
export interface GamePage {
  items: Game[];
  total: number;
}
export const PUZZLE_CATEGORIES = [
  { value: "opening", label: "开局" },
  { value: "tactics", label: "战术" },
  { value: "endgame", label: "残局" },
  { value: "other", label: "其他" },
] as const;
export type PuzzleCategory = (typeof PUZZLE_CATEGORIES)[number]["value"];
export interface Puzzle {
  id: string;
  category: PuzzleCategory;
  sourceType: "manual" | "auto";
  sourceGameId: string | null;
  sourceMoveId: string | null;
  fen: string;
  sideToMove: "white" | "black";
  title: string;
  description: string;
  originalMove: string | null;
  expectedMoves: string[];
  solutionLine: string[];
  errorCategory: string | null;
}
export interface PuzzleListItem extends Puzzle {
  dueAt: string | null;
}
export interface Schedule {
  puzzleId: string;
  dueAt: string;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  lastReviewedAt: string | null;
  totalAttempts: number;
  correctCount: number;
  stability?: number;
  difficulty?: number;
}
export interface ReviewInput {
  schedule: Schedule;
  playedMove: string | null;
  isCorrect: boolean;
  rating: string;
  timeSpentMs: number;
}
export interface OpeningStat {
  eco: string;
  opening: string;
  total: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  scoreRate: number;
}

export type Appearance = "light" | "dark";

export interface ClientPreferences {
  appearance: Appearance;
  sidebarCollapsed: boolean;
  sound: {
    enabled: boolean;
    volume: number;
  };
}

export interface BackupCounts {
  games: number;
  moves: number;
  annotations: number;
  reviewVariations: number;
  puzzles: number;
  reviewSchedules: number;
  reviewLogs: number;
  repertoires: number;
  settings: number;
}

export type BackupWarningCode =
  | "overwritesExistingData"
  | "lichessTokenNotIncluded"
  | "enginePathPreservedLocally"
  | "engineCacheNotIncluded"
  | "appVersionMismatch"
  | "missingClientPreferences";

export interface BackupWarning {
  code: BackupWarningCode;
  message: string;
}

export interface BackupExport {
  filename: string;
  savedPath: string;
  exportedAt: string;
  formatVersion: number;
  dbSchemaVersion: number;
  counts: BackupCounts;
}

export interface BackupInspection {
  formatVersion: number;
  dbSchemaVersion: number;
  appVersion: string;
  exportedAt: string;
  backupCounts: BackupCounts;
  currentCounts: BackupCounts;
  hasClientPreferences: boolean;
  warnings: BackupWarning[];
}

export interface BackupRestoreResult {
  restoredCounts: BackupCounts;
  clientPreferences: ClientPreferences | null;
  warnings: BackupWarning[];
}

export interface PositionExplorerQuery {
  fen: string;
  color?: "white" | "black" | null;
  opponentType?: OpponentType;
  speed?: string | null;
  source?: GameSource | null;
  limitGames?: number;
}

export interface PositionExplorerMove {
  uci: string;
  san: string;
  total: number;
  wins: number;
  draws: number;
  losses: number;
  scoreRate: number;
  lastPlayedAt: string | null;
}

export interface PositionExplorerGame {
  gameId: string;
  moveId: string;
  ply: number;
  playedMoveSan: string;
  whitePlayer: string;
  blackPlayer: string;
  userColor: "white" | "black" | null;
  result: "white" | "black" | "draw" | "unknown";
  playedAt: string | null;
  speed: string | null;
  source: string;
  openingName: string | null;
}

export interface PositionExplorerResult {
  total: number;
  wins: number;
  draws: number;
  losses: number;
  moves: PositionExplorerMove[];
  games: PositionExplorerGame[];
}
