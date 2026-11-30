import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import {
  addMove,
  buildRepertoireChains,
  buildTranspositionMap,
  chainMoveLabel,
  childrenOf,
  deleteBranch,
  endOfLine,
  exportRepertoirePgn,
  importRepertoirePgn,
  moveLabel,
  newRepertoire,
  pathTo,
  positionKey,
  promoteNode,
} from "../src/features/repertoire/model";
import {
  clearNodeNags,
  formatNagList,
  formatNagsText,
  toggleNodeNag,
} from "../src/features/repertoire/nags";
const pgn =
  "{起点说明} 1.e4 {中心计划} c6 (1...e5 $1 {开放局面} 2.Nf3 (2.Bc4 {象的路线}) Nc6) 2.d4 d5 *";
const base = () => newRepertoire("Anti Caro-Kann", "white");
const imported = () => importRepertoirePgn(base(), pgn);
describe("opening repertoire", () => {
  it("imports all nested variations, position comments, and NAGs", () => {
    const book = imported();
    expect(book.nodes).toHaveLength(8);
    const root = childrenOf(book, null)[0];
    expect(childrenOf(book, root.id).map((n) => n.san)).toEqual(["c6", "e5"]);
    const e5 = book.nodes.find((n) => n.san === "e5")!;
    expect(childrenOf(book, e5.id).map((n) => n.san)).toEqual(["Nf3", "Bc4"]);
    expect(e5.nags).toEqual(["$1"]);
    expect(book.notes[positionKey(book.initialFen)]).toBe("起点说明");
    expect(book.notes[positionKey(root.fenAfter)]).toBe("中心计划");
  });
  it("merges repeated PGN without duplicate lines, comments, or loss of disabled status", () => {
    const book = imported();
    book.nodes[1].disabled = true;
    const merged = importRepertoirePgn(book, pgn);
    expect(merged.nodes).toEqual(book.nodes);
    expect(merged.notes).toEqual(book.notes);
  });
  it("uses the same node when playing an existing move and rejects illegal moves", () => {
    const book = imported();
    const result = addMove(book, null, "e2", "e4");
    expect(result.book).toBe(book);
    expect(() => addMove(book, null, "e2", "e5")).toThrow();
    expect(book.nodes).toHaveLength(8);
  });
  it("extends an imported branch leaf with legal moves", () => {
    const book = imported();
    const leaf = book.nodes.find((n) => n.san === "Bc4")!;
    expect(childrenOf(book, leaf.id)).toHaveLength(0);
    const extended = addMove(book, leaf.id, "g8", "f6");
    expect(extended.node.parentId).toBe(leaf.id);
    expect(extended.node.san).toBe("Nf6");
    const reopened = importRepertoirePgn(
      base(),
      exportRepertoirePgn(extended.book),
    );
    expect(reopened.nodes.some((n) => n.san === "Nf6")).toBe(true);
  });
  it("rejects continuation after checkmate", () => {
    const book = importRepertoirePgn(base(), "1.f3 e5 2.g4 Qh4# 0-1");
    const mate = book.nodes.at(-1)!;
    expect(new Chess(mate.fenAfter).isCheckmate()).toBe(true);
    expect(() => addMove(book, mate.id, "a2", "a3")).toThrow("该招法不合法");
    expect(childrenOf(book, mate.id)).toHaveLength(0);
  });
  it("exports/imports nested lines, Unicode multiline notes, NAGs and disabled branches", () => {
    const book = imported();
    const e5 = book.nodes.find((n) => n.san === "e5")!;
    e5.disabled = true;
    book.notes[positionKey(e5.fenAfter)] = "中文 {计划}\n第二行；100%";
    const round = importRepertoirePgn(base(), exportRepertoirePgn(book));
    const fingerprint = (b: typeof book) =>
      b.nodes
        .map((n) => ({
          path: pathTo(b, n.id)
            .map((n) => n.uci)
            .join(" "),
          disabled: n.disabled,
          nags: n.nags,
        }))
        .sort((a, b) => a.path.localeCompare(b.path));
    expect(fingerprint(round)).toEqual(fingerprint(book));
    expect(round.notes).toEqual(book.notes);
  });
  it("rejects illegal moves and invalid FEN without mutating the existing book", () => {
    const book = imported(),
      before = structuredClone(book);
    expect(() => importRepertoirePgn(book, "1.d4 d5 (1...e4) *")).toThrow();
    expect(() =>
      importRepertoirePgn(book, '[SetUp "1"]\n[FEN "invalid"]\n\n1.Kf4 *'),
    ).toThrow();
    expect(book).toEqual(before);
  });
  it("accepts multiple games and merges transposition comments by position without merging branch identity", () => {
    const book = importRepertoirePgn(
      base(),
      '[Event "A"]\n\n1.Nf3 d5 2.d4 {计划甲} *\n\n[Event "B"]\n\n1.d4 d5 2.Nf3 {计划乙} *',
    );
    expect(book.nodes).toHaveLength(6);
    const ends = book.nodes.filter(
      (n) => ["d4", "Nf3"].includes(n.san) && pathTo(book, n.id).length === 3,
    );
    expect(positionKey(ends[0].fenAfter)).toBe(positionKey(ends[1].fenAfter));
    expect(book.notes[positionKey(ends[0].fenAfter)]).toContain("计划甲");
    expect(book.notes[positionKey(ends[0].fenAfter)]).toContain("计划乙");
    const round = importRepertoirePgn(base(), exportRepertoirePgn(book));
    expect(round.nodes).toHaveLength(6);
    expect(round.notes).toEqual(book.notes);
    expect(importRepertoirePgn(round, exportRepertoirePgn(book)).notes).toEqual(
      book.notes,
    );
    const removed = deleteBranch(book, childrenOf(book, null)[0].id);
    expect(removed.nodes).toHaveLength(3);
    expect(removed.notes[positionKey(ends[0].fenAfter)]).toBe(
      book.notes[positionKey(ends[0].fenAfter)],
    );
  });
  it("supports custom initial FEN and underpromotion", () => {
    const fen = "7k/P7/8/8/8/8/8/7K w - - 0 1";
    const book = newRepertoire("promotion", "white", fen);
    const next = addMove(book, null, "a7", "a8", "n");
    expect(next.node.san).toBe("a8=N");
    const round = importRepertoirePgn(book, exportRepertoirePgn(next.book));
    expect(round.nodes[0].uci).toBe("a7a8n");
  });
  it("promotes alternatives without losing tree data and deletes only the selected descendants", () => {
    const book = imported(),
      e5 = book.nodes.find((n) => n.san === "e5")!;
    const promoted = promoteNode(book, e5.id);
    expect(childrenOf(promoted, e5.parentId)[0].id).toBe(e5.id);
    expect(promoted.nodes).toHaveLength(book.nodes.length);
    const removed = deleteBranch(promoted, e5.id);
    expect(removed.nodes.map((n) => n.san)).toEqual(["e4", "c6", "d4", "d5"]);
  });
  it("preserves legal en passant rights in position identity", () => {
    const chess = new Chess();
    for (const move of ["e4", "h6", "e5", "d5"]) chess.move(move);
    expect(positionKey(chess.fen())).toContain("d6");
    expect(positionKey(chess.fen())).not.toBe(
      positionKey(chess.fen().replace("d6", "-")),
    );
  });
});

describe("teaching PGN compatibility", () => {
  it("preserves Z0 null moves, turn changes, continuations, annotations and alternatives", () => {
    const book = importRepertoirePgn(
      base(),
      "{intro} 1.Z0 {wait} e5 (1...d5) 2.Nf3 *",
    );
    const pass = book.nodes.find((n) => n.uci === "0000")!;
    const chess = new Chess();
    chess.move(null);
    expect(pass.fenAfter).toBe(chess.fen());
    expect(pass.san).toBe("--");
    expect(childrenOf(book, pass.id).map((n) => n.san)).toEqual(["e5", "d5"]);
    expect(book.notes[positionKey(pass.fenAfter)]).toBe("wait");
    const round = importRepertoirePgn(base(), exportRepertoirePgn(book));
    expect(round.nodes.map((n) => [n.uci, n.fenAfter])).toEqual(
      book.nodes.map((n) => [n.uci, n.fenAfter]),
    );
    expect(round.notes).toEqual(book.notes);
  });
  it("skips unreachable analysis chapters with their moves and notes", () => {
    const text =
      '[SetUp "1"]\n[FEN "8/8/4k3/8/8/4K3/8/8 b - - 0 25"]\n\n{orphan} 25...Kd5 {orphan move} *\n\n[Event "Main"]\n\n1.e4 e5 *';
    const book = importRepertoirePgn(base(), text);
    expect(book.nodes.map((n) => n.san)).toEqual(["e4", "e5"]);
    expect(book.notes).toEqual({});
  });
  it("can match analysis starts against existing full lines", () => {
    const book = importRepertoirePgn(base(), "1.e4 e5 *");
    const fen = book.nodes[0].fenAfter;
    const result = importRepertoirePgn(
      book,
      `[SetUp "1"]\n[FEN "${fen}"]\n\n1...c5 *`,
    );
    expect(result.nodes.some((n) => n.uci === "@fen")).toBe(false);
    expect(result.nodes.find((n) => n.san === "c5")!.parentId).toBe(
      book.nodes[0].id,
    );
    expect(result.nodes.some((n) => n.san === "c5")).toBe(true);
  });
  it("joins chapters made reachable by other chapters in the same import", () => {
    const chess = new Chess();
    chess.move("e4");
    const e4 = chess.fen();
    chess.move("c5");
    const c5 = chess.fen();
    const text = `[SetUp "1"]\n[FEN "${c5}"]\n\n2.Nf3 *\n\n[SetUp "1"]\n[FEN "${e4}"]\n\n1...c5 *\n\n[Event "Main"]\n\n1.e4 *`;
    const book = importRepertoirePgn(base(), text);
    expect(book.nodes.map((n) => n.san)).toEqual(["e4", "c5", "Nf3"]);
    expect(importRepertoirePgn(book, text)).toEqual(book);
  });
  it("keeps reachable FEN chapters and deduplicates repeated imports", () => {
    const chess = new Chess();
    chess.move("e4");
    const text = `[Event "Chapter"]\n[SetUp "1"]\n[FEN "${chess.fen()}"]\n\n{chapter} 1...Z0 2.Nf3 *\n\n[Event "Main"]\n\n1.e4 e5 *`;
    const book = importRepertoirePgn(base(), text);
    expect(book.nodes.some((n) => n.uci === "@fen")).toBe(false);
    const e4 = book.nodes.find((n) => n.san === "e4")!;
    const waiting = childrenOf(book, e4.id).find((n) => n.uci === "0000")!;
    expect(waiting).toBeDefined();
    expect(book.notes[positionKey(e4.fenAfter)]).toBe("chapter");
    waiting.disabled = true;
    const round = importRepertoirePgn(base(), exportRepertoirePgn(book));
    expect(round.nodes.map((n) => [n.uci, n.fenAfter, n.disabled])).toEqual(
      book.nodes.map((n) => [n.uci, n.fenAfter, n.disabled]),
    );
    expect(round.notes).toEqual(book.notes);
    expect(importRepertoirePgn(book, text).nodes).toEqual(book.nodes);
  });
  it("walks to the end of the first child line from any node", () => {
    const book = imported();
    const d5 = book.nodes.find((n) => n.san === "d5")!;
    const nc6 = book.nodes.find((n) => n.san === "Nc6")!;
    const e5 = book.nodes.find((n) => n.san === "e5")!;
    expect(endOfLine(base(), null)).toBeNull();
    expect(endOfLine(book, null)).toBe(d5.id);
    expect(endOfLine(book, e5.id)).toBe(nc6.id);
    expect(endOfLine(book, d5.id)).toBe(d5.id);
    const promoted = promoteNode(book, e5.id);
    expect(endOfLine(promoted, null)).toBe(nc6.id);
  });
});

describe("compressed repertoire chains", () => {
  const labels = (nodes: ReturnType<typeof buildRepertoireChains>[number]["nodes"]) =>
    nodes.map((node, index) =>
      chainMoveLabel(node, index > 0 ? nodes[index - 1] : undefined),
    );

  it("collapses a single linear line into one chain with compact move labels", () => {
    const book = importRepertoirePgn(base(), "1.e4 e5 2.Nf3 Nc6 3.Bb5 *");
    const chains = buildRepertoireChains(book);
    expect(chains).toHaveLength(1);
    const [chain] = chains;
    expect(chain.siblingIndex).toBe(0);
    expect(chain.head.san).toBe("e4");
    expect(chain.tail.san).toBe("Bb5");
    expect(chain.children).toEqual([]);
    expect(labels(chain.nodes)).toEqual(["1.e4", "e5", "2.Nf3", "Nc6", "3.Bb5"]);
  });

  it("splits at branching nodes and prefixes black-headed child chains with N...san", () => {
    const book = importRepertoirePgn(
      base(),
      "1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 (3...Nf6 4.d4 exd4) 4.c3 Nf6 (4...d6 5.d4) 5.d4 *",
    );
    const chains = buildRepertoireChains(book);
    expect(chains).toHaveLength(1);
    const [trunk] = chains;
    expect(labels(trunk.nodes)).toEqual([
      "1.e4",
      "e5",
      "2.Nf3",
      "Nc6",
      "3.Bc4",
    ]);
    expect(trunk.children).toHaveLength(2);

    const [main, alt] = trunk.children;
    expect(main.siblingIndex).toBe(0);
    expect(labels(main.nodes)).toEqual(["3...Bc5", "4.c3"]);
    expect(main.children).toHaveLength(2);
    expect(labels(main.children[0].nodes)).toEqual(["4...Nf6", "5.d4"]);
    expect(main.children[0].children).toEqual([]);
    expect(labels(main.children[1].nodes)).toEqual(["4...d6", "5.d4"]);
    expect(main.children[1].children).toEqual([]);

    expect(alt.siblingIndex).toBe(1);
    expect(labels(alt.nodes)).toEqual(["3...Nf6", "4.d4", "exd4"]);
    expect(alt.children).toEqual([]);
  });

  it("creates multiple top-level chains with accurate siblingIndex for multiple root moves", () => {
    const book = importRepertoirePgn(
      base(),
      '[Event "A"]\n\n1.e4 e5 *\n\n[Event "B"]\n\n1.d4 d5 *\n\n[Event "C"]\n\n1.c4 e5 *',
    );
    const chains = buildRepertoireChains(book);
    expect(chains).toHaveLength(3);
    expect(chains.map((c) => c.siblingIndex)).toEqual([0, 1, 2]);
    expect(chains.map((c) => labels(c.nodes))).toEqual([
      ["1.e4", "e5"],
      ["1.d4", "d5"],
      ["1.c4", "e5"],
    ]);
    expect(chains.every((c) => c.children.length === 0)).toBe(true);
  });

  it("uses N...san for black moves not preceded by a white move, including null-move and @fen boundaries", () => {
    const withNull = importRepertoirePgn(base(), "1.e4 Z0 2.Nf3 *");
    const [nullChain] = buildRepertoireChains(withNull);
    expect(labels(nullChain.nodes)).toEqual(["1.e4", "--", "2.Nf3"]);

    const blackAfterNullBook = importRepertoirePgn(base(), "1.Z0 e5 *");
    const [blackAfterNull] = buildRepertoireChains(blackAfterNullBook);
    expect(labels(blackAfterNull.nodes)).toEqual(["1.--", "e5"]);

    const customBlack = newRepertoire(
      "Black to move",
      "black",
      "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
    );
    const blackMove = addMove(customBlack, null, "e7", "e5").node;
    expect(chainMoveLabel(blackMove)).toBe("1...e5");
    expect(chainMoveLabel(blackMove, blackMove)).toBe("1...e5");

    const fenNode = {
      ...blackMove,
      id: "fen-node",
      uci: "@fen",
      san: "章节",
    };
    expect(chainMoveLabel(fenNode)).toBe(moveLabel(fenNode));
    expect(chainMoveLabel(blackMove, fenNode)).toBe("1...e5");
  });

  it("truncates cleanly when branching exceeds maxDepth", () => {
    const book = importRepertoirePgn(
      base(),
      "1.e4 e5 (1...c5 2.Nf3 (2.Nc3 Nc6) d6) 2.Nf3 *",
    );
    const chains = buildRepertoireChains(book, 1);
    const [, sicilian] = chains[0].children;
    expect(sicilian.head.san).toBe("c5");
    expect(sicilian.tail.san).toBe("c5");
    expect(sicilian.truncated).toBe(true);
    expect(sicilian.children).toEqual([]);
  });
});

describe("repertoire transpositions", () => {
  it("attaches transposition metadata to leaf branches without marking the canonical node", () => {
    const book = importRepertoirePgn(
      base(),
      [
        '[Event "Canonical"]\n\n1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.d3 Bc5 5.c3 (5.O-O d6) d6 *',
        '[Event "Transposed"]\n\n1.e4 e5 2.Bc4 Bc5 3.Nf3 Nc6 4.d3 Nf6 *',
      ].join("\n\n"),
    );
    const chains = buildRepertoireChains(book);
    const e5Chain = chains[0];
    const [canonicalBranch, transposedBranch] = e5Chain.children;
    const targetNode = canonicalBranch.tail;
    const nextNode = canonicalBranch.children[0].head;
    const leafNode = transposedBranch.tail;

    expect(canonicalBranch.transposition).toBeUndefined();
    expect(transposedBranch.transposition).toEqual({
      targetNodeId: targetNode.id,
      nextNodeId: nextNode.id,
      nextMoveLabel: "5.c3",
      continuationCount: 2,
    });

    const map = buildTranspositionMap(book);
    expect(map.get(targetNode.id)).toBeUndefined();
    expect(map.get(leafNode.id)).toEqual(transposedBranch.transposition);
  });

  it("ignores shared leaf positions until one branch gains a continuation", () => {
    let book = importRepertoirePgn(
      base(),
      '[Event "A"]\n\n1.d4 d5 2.c4 e6 3.Nc3 *\n\n[Event "B"]\n\n1.c4 e6 2.Nc3 d5 3.d4 *',
    );
    expect(buildTranspositionMap(book).size).toBe(0);
    expect(
      buildRepertoireChains(book).every((chain) => !chain.transposition),
    ).toBe(true);

    const [firstRoot, secondRoot] = childrenOf(book, null);
    const leafA = endOfLine(book, firstRoot.id)!;
    const leafB = endOfLine(book, secondRoot.id)!;
    const extended = addMove(book, leafB, "g8", "f6");
    book = extended.book;

    const map = buildTranspositionMap(book);
    expect(map.get(leafB)).toBeUndefined();
    expect(map.get(leafA)).toEqual({
      targetNodeId: leafB,
      nextNodeId: extended.node.id,
      nextMoveLabel: "3...Nf6",
      continuationCount: 1,
    });
  });

  it("keeps the branch with continuations canonical even after promoting a leaf branch", () => {
    const book = importRepertoirePgn(
      base(),
      '[Event "A"]\n\n1.d4 d5 2.c4 e6 3.Nc3 Nf6 *\n\n[Event "B"]\n\n1.c4 e6 2.Nc3 d5 3.d4 *',
    );
    const [, c4Root] = childrenOf(book, null);
    const promoted = promoteNode(book, c4Root.id);
    const chains = buildRepertoireChains(promoted);
    const [promotedBranch, d4Branch] = chains;
    const canonicalNode = d4Branch.nodes.find((n) => n.san === "Nc3")!;
    const nf6Node = d4Branch.nodes.find((n) => n.san === "Nf6")!;

    expect(promotedBranch.head.id).toBe(c4Root.id);
    expect(promotedBranch.transposition).toEqual({
      targetNodeId: canonicalNode.id,
      nextNodeId: nf6Node.id,
      nextMoveLabel: "3...Nf6",
      continuationCount: 1,
    });
    expect(d4Branch.transposition).toBeUndefined();
  });

  it("clears or retargets transpositions when the canonical branch is deleted", () => {
    const twoWay = importRepertoirePgn(
      base(),
      '[Event "A"]\n\n1.d4 d5 2.c4 e6 3.Nc3 Nf6 *\n\n[Event "B"]\n\n1.c4 e6 2.Nc3 d5 3.d4 *',
    );
    const [d4Root, c4Root] = childrenOf(twoWay, null);
    const leafB = twoWay.nodes.find(
      (n) => pathTo(twoWay, n.id)[0].id === c4Root.id && n.san === "d4",
    )!;
    expect(buildTranspositionMap(twoWay).get(leafB.id)).toBeDefined();

    const afterDelete = deleteBranch(twoWay, d4Root.id);
    expect(buildTranspositionMap(afterDelete).get(leafB.id)).toBeUndefined();

    const threeWay = importRepertoirePgn(
      base(),
      [
        '[Event "A"]\n\n1.d4 d5 2.c4 e6 3.Nc3 Nf6 *',
        '[Event "B"]\n\n1.c4 e6 2.Nc3 d5 3.d4 Be7 *',
        '[Event "C"]\n\n1.d4 e6 2.c4 d5 3.Nc3 *',
      ].join("\n\n"),
    );
    const [branchA, branchB] = childrenOf(threeWay, null);
    const leafC = threeWay.nodes.find(
      (n) =>
        n.san === "Nc3" &&
        pathTo(threeWay, n.id)
          .map((m) => m.san)
          .join(" ") === "d4 e6 c4 d5 Nc3",
    )!;
    expect(buildTranspositionMap(threeWay).get(leafC.id)?.nextMoveLabel).toBe(
      "3...Nf6",
    );

    const retargeted = deleteBranch(
      threeWay,
      threeWay.nodes.find(
        (n) =>
          n.san === "d5" &&
          pathTo(threeWay, n.id)
            .map((m) => m.san)
            .join(" ") === "d4 d5",
      )!.id,
    );
    const canonicalB = retargeted.nodes.find(
      (n) => pathTo(retargeted, n.id)[0].id === branchB.id && n.san === "d4",
    )!;
    const be7 = retargeted.nodes.find((n) => n.san === "Be7")!;
    expect(buildTranspositionMap(retargeted).get(leafC.id)).toEqual({
      targetNodeId: canonicalB.id,
      nextNodeId: be7.id,
      nextMoveLabel: "3...Be7",
      continuationCount: 1,
    });
    expect(branchA.san).toBe("d4");
  });

  it("does not create a transposition cycle back to an ancestor position", () => {
    const book = importRepertoirePgn(
      base(),
      "1.e4 e5 2.Nf3 (2.Bc4) Nc6 3.Ng1 Nb8 *",
    );
    const nb8 = book.nodes.find((n) => n.san === "Nb8")!;
    expect(buildTranspositionMap(book).get(nb8.id)).toBeUndefined();
    expect(endOfLine(book, nb8.id)).toBe(nb8.id);
  });

  it("walks endOfLine through transpositions to the end of the canonical line", () => {
    const book = importRepertoirePgn(
      base(),
      '[Event "A"]\n\n1.d4 d5 2.c4 e6 3.Nc3 Nf6 4.Bg5 *\n\n[Event "B"]\n\n1.c4 e6 2.Nc3 d5 3.d4 *',
    );
    const [d4Root, c4Root] = childrenOf(book, null);
    const canonicalEnd = book.nodes.find((n) => n.san === "Bg5")!;
    const transposedLeaf = book.nodes.find(
      (n) => pathTo(book, n.id)[0].id === c4Root.id && n.san === "d4",
    )!;

    expect(endOfLine(book, d4Root.id)).toBe(canonicalEnd.id);
    expect(endOfLine(book, c4Root.id)).toBe(canonicalEnd.id);
    expect(endOfLine(book, transposedLeaf.id)).toBe(canonicalEnd.id);
  });
});

describe("repertoire PGN move annotations (NAGs)", () => {
  it("toggles move and position NAGs with per-category mutual exclusivity", () => {
    let book = importRepertoirePgn(base(), "1.e4 e5 2.Nf3 *");
    const e4 = book.nodes.find((n) => n.san === "e4")!;

    book = toggleNodeNag(book, e4.id, "$1");
    expect(book.nodes.find((n) => n.id === e4.id)!.nags).toEqual(["$1"]);

    // Switching move assessment replaces $1 with $4 (??)
    book = toggleNodeNag(book, e4.id, "$4");
    expect(book.nodes.find((n) => n.id === e4.id)!.nags).toEqual(["$4"]);

    // Adding a position assessment keeps the move assessment first
    book = toggleNodeNag(book, e4.id, "$14");
    expect(book.nodes.find((n) => n.id === e4.id)!.nags).toEqual(["$4", "$14"]);

    // Switching position assessment replaces $14 with $19 (-+)
    book = toggleNodeNag(book, e4.id, "$19");
    expect(book.nodes.find((n) => n.id === e4.id)!.nags).toEqual(["$4", "$19"]);

    // Clicking an active NAG toggles it off
    book = toggleNodeNag(book, e4.id, "$4");
    expect(book.nodes.find((n) => n.id === e4.id)!.nags).toEqual(["$19"]);

    // Clearing removes all NAGs
    book = clearNodeNags(book, e4.id);
    expect(book.nodes.find((n) => n.id === e4.id)!.nags).toEqual([]);
  });

  it("preserves other imported PGN NAGs and ignores @fen setup nodes", () => {
    let book = importRepertoirePgn(base(), "1.e4 $146 e5 *");
    const e4 = book.nodes.find((n) => n.san === "e4")!;
    book = toggleNodeNag(book, e4.id, "$3");
    book = toggleNodeNag(book, e4.id, "$16");
    const updated = book.nodes.find((n) => n.id === e4.id)!;
    expect(updated.nags).toEqual(["$3", "$16", "$146"]);
    expect(formatNagsText(updated.nags)).toBe("!!±N");
    expect(formatNagList(updated.nags).map((item) => item.symbol)).toEqual([
      "!!",
      "±",
      "N",
    ]);

    const withSetup = {
      ...book,
      nodes: [
        ...book.nodes,
        {
          ...e4,
          id: "fen-root",
          parentId: null,
          uci: "@fen",
          san: "分析",
          nags: [],
        },
      ],
    };
    expect(toggleNodeNag(withSetup, "fen-root", "$1")).toBe(withSetup);
  });

  it("exports PGN-compliant $N NAG tokens and round-trips cleanly", () => {
    let book = importRepertoirePgn(base(), "1.e4 e5 2.Nf3 *");
    const e4 = book.nodes.find((n) => n.san === "e4")!;
    const e5 = book.nodes.find((n) => n.san === "e5")!;
    const nf3 = book.nodes.find((n) => n.san === "Nf3")!;

    book = toggleNodeNag(book, e4.id, "$1");
    book = toggleNodeNag(book, e5.id, "$2");
    book = toggleNodeNag(book, e5.id, "$14");
    book = toggleNodeNag(book, nf3.id, "$4");

    const exported = exportRepertoirePgn(book);
    expect(exported).toContain("1. e4 $1");
    expect(exported).toContain("1... e5 $2 $14");
    expect(exported).toContain("2. Nf3 $4");

    const reimported = importRepertoirePgn(base(), exported);
    expect(reimported.nodes.map((n) => [n.san, n.nags])).toEqual([
      ["e4", ["$1"]],
      ["e5", ["$2", "$14"]],
      ["Nf3", ["$4"]],
    ]);
  });
});
