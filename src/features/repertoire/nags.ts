import type { Repertoire } from "./model";

export type NagCategory = "move" | "position";

export type MoveNagCode = "$3" | "$1" | "$5" | "$6" | "$2" | "$4" | "$7";

export type PositionNagCode =
  | "$18"
  | "$16"
  | "$14"
  | "$10"
  | "$13"
  | "$15"
  | "$17"
  | "$19";

export type EditableNagCode = MoveNagCode | PositionNagCode;

export interface NagDefinition<T extends EditableNagCode = EditableNagCode> {
  readonly code: T;
  readonly symbol: string;
  readonly label: string;
  readonly category: NagCategory;
  readonly colorClass: string;
}

export const MOVE_NAGS: readonly NagDefinition<MoveNagCode>[] = [
  {
    code: "$3",
    symbol: "!!",
    label: "妙着",
    category: "move",
    colorClass: "text-nag-brilliant",
  },
  {
    code: "$1",
    symbol: "!",
    label: "好棋",
    category: "move",
    colorClass: "text-nag-good",
  },
  {
    code: "$5",
    symbol: "!?",
    label: "有趣的招法",
    category: "move",
    colorClass: "text-nag-interesting",
  },
  {
    code: "$6",
    symbol: "?!",
    label: "可疑的招法",
    category: "move",
    colorClass: "text-nag-dubious",
  },
  {
    code: "$2",
    symbol: "?",
    label: "错着",
    category: "move",
    colorClass: "text-nag-mistake",
  },
  {
    code: "$4",
    symbol: "??",
    label: "严重失误",
    category: "move",
    colorClass: "text-nag-blunder",
  },
  {
    code: "$7",
    symbol: "□",
    label: "唯一招",
    category: "move",
    colorClass: "text-accent-ink",
  },
] as const;

export const POSITION_NAGS: readonly NagDefinition<PositionNagCode>[] = [
  {
    code: "$18",
    symbol: "+-",
    label: "白胜势",
    category: "position",
    colorClass: "text-accent-ink",
  },
  {
    code: "$16",
    symbol: "±",
    label: "白优",
    category: "position",
    colorClass: "text-accent-ink",
  },
  {
    code: "$14",
    symbol: "⩲",
    label: "白稍优",
    category: "position",
    colorClass: "text-accent-ink",
  },
  {
    code: "$10",
    symbol: "=",
    label: "均势",
    category: "position",
    colorClass: "text-accent-ink",
  },
  {
    code: "$13",
    symbol: "∞",
    label: "局面不明",
    category: "position",
    colorClass: "text-accent-ink",
  },
  {
    code: "$15",
    symbol: "⩱",
    label: "黑稍优",
    category: "position",
    colorClass: "text-accent-ink",
  },
  {
    code: "$17",
    symbol: "∓",
    label: "黑优",
    category: "position",
    colorClass: "text-accent-ink",
  },
  {
    code: "$19",
    symbol: "-+",
    label: "黑胜势",
    category: "position",
    colorClass: "text-accent-ink",
  },
] as const;

const EXTRA_NAG_SYMBOLS: Readonly<Record<string, string>> = {
  $22: "⨀",
  $32: "⟳",
  $36: "↑",
  $40: "→",
  $44: "=∞",
  $132: "⇆",
  $146: "N",
};

const ALL_EDITABLE_NAGS: readonly NagDefinition[] = [
  ...MOVE_NAGS,
  ...POSITION_NAGS,
];

const NAG_BY_CODE = new Map<string, NagDefinition>(
  ALL_EDITABLE_NAGS.map((nag) => [nag.code, nag]),
);

const MOVE_NAG_CODES = new Set<string>(MOVE_NAGS.map((nag) => nag.code));
const POSITION_NAG_CODES = new Set<string>(POSITION_NAGS.map((nag) => nag.code));

export interface FormattedNag {
  readonly code: string;
  readonly symbol: string;
  readonly colorClass: string;
}

export function formatNagList(nags: readonly string[]): FormattedNag[] {
  const result: FormattedNag[] = [];
  for (const code of nags) {
    const known = NAG_BY_CODE.get(code);
    if (known) {
      result.push({
        code,
        symbol: known.symbol,
        colorClass: known.colorClass,
      });
      continue;
    }
    const extraSymbol = EXTRA_NAG_SYMBOLS[code];
    if (extraSymbol) {
      result.push({
        code,
        symbol: extraSymbol,
        colorClass: "text-accent-ink",
      });
    }
  }
  return result;
}

export function formatNagsText(nags: readonly string[]): string {
  return formatNagList(nags)
    .map((item) => item.symbol)
    .join("");
}

function sortNagsCanonically(nags: readonly string[]): string[] {
  const move: string[] = [];
  const position: string[] = [];
  const other: string[] = [];
  const seen = new Set<string>();
  for (const nag of nags) {
    if (seen.has(nag)) continue;
    seen.add(nag);
    if (MOVE_NAG_CODES.has(nag)) move.push(nag);
    else if (POSITION_NAG_CODES.has(nag)) position.push(nag);
    else other.push(nag);
  }
  return [...move, ...position, ...other];
}

export function toggleNagInList(
  current: readonly string[],
  code: EditableNagCode,
): string[] {
  const hasCode = current.includes(code);
  if (hasCode) {
    return current.filter((item) => item !== code);
  }
  const sameCategory = MOVE_NAG_CODES.has(code)
    ? MOVE_NAG_CODES
    : POSITION_NAG_CODES;
  const filtered = current.filter((item) => !sameCategory.has(item));
  return sortNagsCanonically([...filtered, code]);
}

export function toggleNodeNag(
  book: Repertoire,
  nodeId: string,
  code: EditableNagCode,
): Repertoire {
  const target = book.nodes.find((node) => node.id === nodeId);
  if (!target || target.uci === "@fen") return book;
  return {
    ...book,
    nodes: book.nodes.map((node) =>
      node.id === nodeId
        ? { ...node, nags: toggleNagInList(node.nags, code) }
        : node,
    ),
  };
}

export function clearNodeNags(book: Repertoire, nodeId: string): Repertoire {
  const target = book.nodes.find((node) => node.id === nodeId);
  if (!target || target.nags.length === 0) return book;
  return {
    ...book,
    nodes: book.nodes.map((node) =>
      node.id === nodeId ? { ...node, nags: [] } : node,
    ),
  };
}
