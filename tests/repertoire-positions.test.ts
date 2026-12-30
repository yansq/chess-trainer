import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import {
  buildRepertoirePositionIndex,
  getRepertoirePositionMatches,
} from "../src/features/repertoire/positions";
import {
  importRepertoirePgn,
  newRepertoire,
  type Repertoire,
  type RepertoireNode,
} from "../src/features/repertoire/model";

describe("buildRepertoirePositionIndex and getRepertoirePositionMatches", () => {
  it("indexes root initialFen with nodeId null and regular move nodes by fenAfter", () => {
    const startFen = new Chess().fen();
    const book = importRepertoirePgn(
      newRepertoire("White e4", "white"),
      "1.e4 e5 2.Nf3 *",
    );
    const e4Node = book.nodes.find((n) => n.san === "e4")!;
    const e5Node = book.nodes.find((n) => n.san === "e5")!;
    const nf3Node = book.nodes.find((n) => n.san === "Nf3")!;

    const index = buildRepertoirePositionIndex([book]);

    expect(getRepertoirePositionMatches(startFen, index)).toEqual([
      {
        bookId: book.id,
        bookName: "White e4",
        bookSide: "white",
        nodeId: null,
      },
    ]);
    expect(getRepertoirePositionMatches(e4Node.fenAfter, index)).toEqual([
      {
        bookId: book.id,
        bookName: "White e4",
        bookSide: "white",
        nodeId: e4Node.id,
      },
    ]);
    expect(getRepertoirePositionMatches(e5Node.fenAfter, index)).toEqual([
      {
        bookId: book.id,
        bookName: "White e4",
        bookSide: "white",
        nodeId: e5Node.id,
      },
    ]);
    expect(getRepertoirePositionMatches(nf3Node.fenAfter, index)).toEqual([
      {
        bookId: book.id,
        bookName: "White e4",
        bookSide: "white",
        nodeId: nf3Node.id,
      },
    ]);

    const d4Chess = new Chess();
    d4Chess.move("d4");
    expect(getRepertoirePositionMatches(d4Chess.fen(), index)).toEqual([]);
  });

  it("indexes @fen setup nodes and their enabled child moves", () => {
    const setupChess = new Chess();
    setupChess.move("e4");
    setupChess.move("c5");
    const setupFen = setupChess.fen();

    const childChess = new Chess(setupFen);
    const nf3 = childChess.move("Nf3");

    const setupNode: RepertoireNode = {
      id: "setup-1",
      parentId: null,
      uci: "@fen",
      san: "Sicilian Setup",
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

    const index = buildRepertoirePositionIndex([book]);

    expect(getRepertoirePositionMatches(setupFen, index)).toEqual([
      {
        bookId: book.id,
        bookName: "With Setup",
        bookSide: "white",
        nodeId: "setup-1",
      },
    ]);
    expect(getRepertoirePositionMatches(childChess.fen(), index)).toEqual([
      {
        bookId: book.id,
        bookName: "With Setup",
        bookSide: "white",
        nodeId: "move-1",
      },
    ]);
  });

  it("matches transpositions that differ in halfmove and fullmove counters", () => {
    const book = importRepertoirePgn(
      newRepertoire("Queen's Gambit", "white"),
      "1.d4 d5 2.c4 *",
    );
    const c4Node = book.nodes.find((n) => n.san === "c4")!;
    const index = buildRepertoirePositionIndex([book]);

    const transposedFen = `${c4Node.fenAfter.split(" ").slice(0, 4).join(" ")} 4 9`;
    expect(getRepertoirePositionMatches(transposedFen, index)).toEqual([
      {
        bookId: book.id,
        bookName: "Queen's Gambit",
        bookSide: "white",
        nodeId: c4Node.id,
      },
    ]);
  });

  it("never replaces root nodeId null even if a node reaches book.initialFen", () => {
    const startFen = new Chess().fen();
    const book = importRepertoirePgn(
      newRepertoire("Repeat Start", "white"),
      "1.Nf3 Nf6 2.Ng1 Ng8 *",
    );
    const index = buildRepertoirePositionIndex([book]);

    expect(getRepertoirePositionMatches(startFen, index)).toEqual([
      {
        bookId: book.id,
        bookName: "Repeat Start",
        bookSide: "white",
        nodeId: null,
      },
    ]);
  });

  it("deduplicates within one book preferring nodes with enabled children over leaves and falls back when disabled", () => {
    const line1 = importRepertoirePgn(
      newRepertoire("Transposition Priority", "white"),
      "1.d4 Nf6 2.c4 e6 *",
    );
    const book = importRepertoirePgn(line1, "1.c4 e6 2.d4 Nf6 3.Nf3 *");
    const leafE6 = book.nodes[3]!;
    const branchNf6 = book.nodes[7]!;
    const nf3 = book.nodes[8]!;
    expect(leafE6.san).toBe("e6");
    expect(branchNf6.san).toBe("Nf6");
    expect(nf3.san).toBe("Nf3");

    expect(leafE6.fenAfter.split(" ").slice(0, 4).join(" ")).toBe(
      branchNf6.fenAfter.split(" ").slice(0, 4).join(" "),
    );

    const index = buildRepertoirePositionIndex([book]);
    expect(getRepertoirePositionMatches(leafE6.fenAfter, index)).toEqual([
      {
        bookId: book.id,
        bookName: "Transposition Priority",
        bookSide: "white",
        nodeId: branchNf6.id,
      },
    ]);

    nf3.disabled = true;
    const afterChildDisabled = buildRepertoirePositionIndex([book]);
    expect(
      getRepertoirePositionMatches(leafE6.fenAfter, afterChildDisabled),
    ).toEqual([
      {
        bookId: book.id,
        bookName: "Transposition Priority",
        bookSide: "white",
        nodeId: leafE6.id,
      },
    ]);

    nf3.disabled = false;
    leafE6.disabled = true;
    const afterFirstDisabled = buildRepertoirePositionIndex([book]);
    expect(
      getRepertoirePositionMatches(leafE6.fenAfter, afterFirstDisabled),
    ).toEqual([
      {
        bookId: book.id,
        bookName: "Transposition Priority",
        bookSide: "white",
        nodeId: branchNf6.id,
      },
    ]);
  });

  it("keeps the first node when multiple nodes for the same position both have enabled children", () => {
    const line1 = importRepertoirePgn(
      newRepertoire("Both Have Children", "white"),
      "1.d4 Nf6 2.c4 e6 3.Nf3 *",
    );
    const book = importRepertoirePgn(line1, "1.c4 e6 2.d4 Nf6 3.Nc3 *");
    const firstTransposition = book.nodes[3]!;
    const secondTransposition = book.nodes[8]!;
    expect(firstTransposition.san).toBe("e6");
    expect(secondTransposition.san).toBe("Nf6");
    expect(firstTransposition.id).not.toBe(secondTransposition.id);

    const index = buildRepertoirePositionIndex([book]);
    expect(
      getRepertoirePositionMatches(firstTransposition.fenAfter, index),
    ).toEqual([
      {
        bookId: book.id,
        bookName: "Both Have Children",
        bookSide: "white",
        nodeId: firstTransposition.id,
      },
    ]);
  });

  it("excludes disabled ancestors regardless of node order and handles cycles safely", () => {
    const base = importRepertoirePgn(
      newRepertoire("Disabled Ancestor", "white"),
      "1.e4 e5 2.Nf3 Nc6 *",
    );
    const e4 = base.nodes.find((n) => n.san === "e4")!;
    const e5 = base.nodes.find((n) => n.san === "e5")!;
    const nf3 = base.nodes.find((n) => n.san === "Nf3")!;
    const nc6 = base.nodes.find((n) => n.san === "Nc6")!;
    e5.disabled = true;

    const reversedBook: Repertoire = {
      ...base,
      nodes: [...base.nodes].reverse(),
    };

    const chessAfterA3 = new Chess();
    chessAfterA3.move("a3");
    const cyclicBook: Repertoire = {
      ...newRepertoire("Cycle", "white"),
      nodes: [
        {
          id: "c1",
          parentId: "c2",
          uci: "a2a3",
          san: "a3",
          fenBefore: new Chess().fen(),
          fenAfter: chessAfterA3.fen(),
          order: 0,
          disabled: false,
          nags: [],
        },
        {
          id: "c2",
          parentId: "c1",
          uci: "b2b3",
          san: "b3",
          fenBefore: chessAfterA3.fen(),
          fenAfter: chessAfterA3.fen(),
          order: 0,
          disabled: false,
          nags: [],
        },
      ],
    };

    const index = buildRepertoirePositionIndex([reversedBook, cyclicBook]);

    expect(getRepertoirePositionMatches(e4.fenAfter, index)).toEqual([
      {
        bookId: reversedBook.id,
        bookName: "Disabled Ancestor",
        bookSide: "white",
        nodeId: e4.id,
      },
    ]);
    expect(getRepertoirePositionMatches(e5.fenAfter, index)).toEqual([]);
    expect(getRepertoirePositionMatches(nf3.fenAfter, index)).toEqual([]);
    expect(getRepertoirePositionMatches(nc6.fenAfter, index)).toEqual([]);
    expect(getRepertoirePositionMatches(chessAfterA3.fen(), index)).toEqual([
      {
        bookId: cyclicBook.id,
        bookName: "Cycle",
        bookSide: "white",
        nodeId: "c1",
      },
    ]);
  });

  it("orders matches by preferredSide while preserving relative order", () => {
    const blackA = importRepertoirePgn(
      newRepertoire("Black A", "black"),
      "1.e4 c5 *",
    );
    const whiteA = importRepertoirePgn(
      newRepertoire("White A", "white"),
      "1.e4 e5 *",
    );
    const blackB = importRepertoirePgn(
      newRepertoire("Black B", "black"),
      "1.e4 e6 *",
    );
    const whiteB = importRepertoirePgn(
      newRepertoire("White B", "white"),
      "1.e4 d5 *",
    );

    const e4Fen = whiteA.nodes.find((n) => n.san === "e4")!.fenAfter;
    const index = buildRepertoirePositionIndex([
      blackA,
      whiteA,
      blackB,
      whiteB,
    ]);

    expect(
      getRepertoirePositionMatches(e4Fen, index).map((m) => m.bookName),
    ).toEqual(["Black A", "White A", "Black B", "White B"]);

    expect(
      getRepertoirePositionMatches(e4Fen, index, "white").map(
        (m) => m.bookName,
      ),
    ).toEqual(["White A", "White B", "Black A", "Black B"]);

    expect(
      getRepertoirePositionMatches(e4Fen, index, "black").map(
        (m) => m.bookName,
      ),
    ).toEqual(["Black A", "Black B", "White A", "White B"]);

    expect(
      getRepertoirePositionMatches(e4Fen, index, null).map((m) => m.bookName),
    ).toEqual(["Black A", "White A", "Black B", "White B"]);
  });
});
