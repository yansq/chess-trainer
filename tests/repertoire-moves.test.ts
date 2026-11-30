import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import {
  buildRepertoireMoveIndex,
  isMoveInRepertoire,
  resolveMoveListBadge,
} from "../src/features/analysis/repertoire-moves";
import {
  addMove,
  importRepertoirePgn,
  newRepertoire,
  type Repertoire,
  type RepertoireNode,
} from "../src/features/repertoire/model";
import type { MoveQuality } from "../src/features/analysis/move-quality";

function makeMove(
  fenBefore: string,
  sanOrUci: { from: string; to: string; promotion?: string },
) {
  const chess = new Chess(fenBefore);
  const played = chess.move(sanOrUci);
  return {
    fenBefore,
    fenAfter: chess.fen(),
    uci: `${played.from}${played.to}${played.promotion ?? ""}`,
  };
}

function makeQuality(
  overrides: Partial<MoveQuality> & Pick<MoveQuality, "fen" | "category">,
): MoveQuality {
  return {
    moveId: "m1",
    candidate: null,
    status: "",
    ...overrides,
  };
}

describe("buildRepertoireMoveIndex and isMoveInRepertoire", () => {
  it("matches moves across multiple white and black repertoires by position and uci", () => {
    const whiteBook = importRepertoirePgn(
      newRepertoire("White e4", "white"),
      "1.e4 e5 2.Nf3 Nc6 *",
    );
    const blackBook = importRepertoirePgn(
      newRepertoire("Black Sicilian", "black"),
      "1.e4 c5 2.Nf3 d6 *",
    );

    const index = buildRepertoireMoveIndex([whiteBook, blackBook]);

    const startFen = new Chess().fen();
    const e4 = makeMove(startFen, { from: "e2", to: "e4" });
    const e5 = makeMove(e4.fenAfter, { from: "e7", to: "e5" });
    const c5 = makeMove(e4.fenAfter, { from: "c7", to: "c5" });
    const d6 = makeMove(
      makeMove(c5.fenAfter, { from: "g1", to: "f3" }).fenAfter,
      { from: "d7", to: "d6" },
    );
    const d4 = makeMove(startFen, { from: "d2", to: "d4" });

    expect(isMoveInRepertoire(e4, index)).toBe(true);
    expect(isMoveInRepertoire(e5, index)).toBe(true);
    expect(isMoveInRepertoire(c5, index)).toBe(true);
    expect(isMoveInRepertoire(d6, index)).toBe(true);
    expect(isMoveInRepertoire(d4, index)).toBe(false);
  });

  it("matches transpositions that differ in halfmove and fullmove counters", () => {
    const book = importRepertoirePgn(
      newRepertoire("Queen's Gambit", "white"),
      "1.d4 d5 2.c4 e6 *",
    );
    const index = buildRepertoireMoveIndex([book]);

    // Reach the same position after 1.d4 d5 with different halfmove/fullmove counters
    const transposedBefore =
      "rnbqkbnr/ppp1pppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq - 4 7";
    const c4AfterD4D5Fen =
      "rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 3 5";
    expect(
      isMoveInRepertoire(
        { fenBefore: c4AfterD4D5Fen, uci: "c2c4" },
        index,
      ),
    ).toBe(true);
    expect(
      isMoveInRepertoire(
        { fenBefore: transposedBefore, uci: "b1c3" },
        index,
      ),
    ).toBe(false);
  });

  it("ignores @fen setup nodes while indexing enabled moves underneath them", () => {
    const startChess = new Chess();
    startChess.move("e4");
    startChess.move("c5");
    const setupFen = startChess.fen();

    const childChess = new Chess(setupFen);
    const nf3 = childChess.move("Nf3");

    const setupNode: RepertoireNode = {
      id: "setup-1",
      parentId: null,
      uci: "@fen",
      san: "Sicilian",
      fenBefore: new Chess().fen(),
      fenAfter: setupFen,
      order: 0,
      disabled: false,
      nags: [],
    };
    const moveNode: RepertoireNode = {
      id: "move-1",
      parentId: "setup-1",
      uci: "g1f3",
      san: nf3.san,
      fenBefore: setupFen,
      fenAfter: childChess.fen(),
      order: 0,
      disabled: false,
      nags: [],
    };
    const book: Repertoire = {
      ...newRepertoire("With Setup", "white"),
      nodes: [setupNode, moveNode],
    };

    const index = buildRepertoireMoveIndex([book]);

    expect(
      isMoveInRepertoire(
        { fenBefore: setupNode.fenBefore, uci: "@fen" },
        index,
      ),
    ).toBe(false);
    expect(
      isMoveInRepertoire({ fenBefore: setupFen, uci: "g1f3" }, index),
    ).toBe(true);
  });

  it("excludes directly disabled nodes and descendants regardless of node order, and handles cycles", () => {
    const base = importRepertoirePgn(
      newRepertoire("Disabled Test", "white"),
      "1.e4 e5 2.Nf3 Nc6 *",
    );
    const e5 = base.nodes.find((n) => n.san === "e5")!;
    const nf3 = base.nodes.find((n) => n.san === "Nf3")!;
    const nc6 = base.nodes.find((n) => n.san === "Nc6")!;
    e5.disabled = true;

    // Reverse node order so descendants appear before disabled ancestor
    const reversedBook: Repertoire = {
      ...base,
      nodes: [...base.nodes].reverse(),
    };

    // Cyclic nodes (should not hang)
    const cyclicBook: Repertoire = {
      ...newRepertoire("Cycle", "white"),
      nodes: [
        {
          id: "c1",
          parentId: "c2",
          uci: "a2a3",
          san: "a3",
          fenBefore: new Chess().fen(),
          fenAfter: new Chess().fen(),
          order: 0,
          disabled: false,
          nags: [],
        },
        {
          id: "c2",
          parentId: "c1",
          uci: "b2b3",
          san: "b3",
          fenBefore: new Chess().fen(),
          fenAfter: new Chess().fen(),
          order: 0,
          disabled: false,
          nags: [],
        },
      ],
    };

    const disabledOnlyIndex = buildRepertoireMoveIndex([
      reversedBook,
      cyclicBook,
    ]);
    const e4 = base.nodes.find((n) => n.san === "e4")!;

    expect(isMoveInRepertoire(e4, disabledOnlyIndex)).toBe(true);
    expect(isMoveInRepertoire(e5, disabledOnlyIndex)).toBe(false);
    expect(isMoveInRepertoire(nf3, disabledOnlyIndex)).toBe(false);
    expect(isMoveInRepertoire(nc6, disabledOnlyIndex)).toBe(false);

    // Move enabled in another branch or book remains indexed
    let secondBook = newRepertoire("Alternative", "white");
    const altE4 = addMove(secondBook, null, "e2", "e4");
    secondBook = altE4.book;
    const altE5 = addMove(secondBook, altE4.node.id, "e7", "e5");
    secondBook = altE5.book;

    const combinedIndex = buildRepertoireMoveIndex([reversedBook, secondBook]);
    expect(isMoveInRepertoire(e5, combinedIndex)).toBe(true);
    expect(isMoveInRepertoire(nf3, combinedIndex)).toBe(false);
  });
});

describe("resolveMoveListBadge", () => {
  const fenAfter =
    "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

  it("returns book badge when inRepertoire is true and no quality is present", () => {
    expect(
      resolveMoveListBadge({
        inRepertoire: true,
        quality: undefined,
        fenAfter,
      }),
    ).toEqual({ kind: "book" });
  });

  it.each(["Good", "Inaccuracy", "Mistake", "Blunder"] as const)(
    "prioritizes book badge over %s quality badge when inRepertoire is true",
    (category) => {
      expect(
        resolveMoveListBadge({
          inRepertoire: true,
          quality: makeQuality({ fen: fenAfter, category }),
          fenAfter,
        }),
      ).toEqual({ kind: "book" });
    },
  );

  it("returns quality badge when inRepertoire is false and quality matches fenAfter with empty status", () => {
    expect(
      resolveMoveListBadge({
        inRepertoire: false,
        quality: makeQuality({ fen: fenAfter, category: "Mistake" }),
        fenAfter,
      }),
    ).toEqual({ kind: "quality", category: "Mistake" });
  });

  it("returns null when inRepertoire is false and quality is missing, stale, in-progress, or uncategorized", () => {
    expect(
      resolveMoveListBadge({
        inRepertoire: false,
        quality: undefined,
        fenAfter,
      }),
    ).toBeNull();

    expect(
      resolveMoveListBadge({
        inRepertoire: false,
        quality: makeQuality({ fen: "different-fen", category: "Blunder" }),
        fenAfter,
      }),
    ).toBeNull();

    expect(
      resolveMoveListBadge({
        inRepertoire: false,
        quality: makeQuality({
          fen: fenAfter,
          category: "Inaccuracy",
          status: "评估招法…",
        }),
        fenAfter,
      }),
    ).toBeNull();

    expect(
      resolveMoveListBadge({
        inRepertoire: false,
        quality: makeQuality({ fen: fenAfter, category: null }),
        fenAfter,
      }),
    ).toBeNull();
  });
});
