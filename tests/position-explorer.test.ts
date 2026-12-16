import { describe, expect, it, vi } from "vitest";
import {
  defaultExplorerFilter,
  explorerQueryKey,
  formatScorePercent,
  opponentInfo,
  parseUciMove,
  startPositionExplorerQuery,
  toPositionExplorerQuery,
  wdlBarSegments,
  type ExplorerRequestState,
} from "../src/features/explorer/model";
import type {
  PositionExplorerGame,
  PositionExplorerResult,
} from "../src/shared/types";

function flushMicrotasks() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function sampleResult(total = 5): PositionExplorerResult {
  return {
    total,
    wins: 3,
    draws: 1,
    losses: 1,
    moves: [
      {
        uci: "e2e4",
        san: "e4",
        total,
        wins: 3,
        draws: 1,
        losses: 1,
        scoreRate: 0.7,
        lastPlayedAt: "2026-01-10T12:00:00Z",
      },
    ],
    games: [],
  };
}

function makeGame(
  overrides: Partial<PositionExplorerGame> = {},
): PositionExplorerGame {
  return {
    gameId: "g1",
    moveId: "m1",
    ply: 1,
    playedMoveSan: "e4",
    whitePlayer: "Alice",
    blackPlayer: "Bob",
    userColor: "white",
    result: "white",
    playedAt: "2026-01-10T12:00:00Z",
    speed: "blitz",
    source: "lichess",
    openingName: "King's Pawn",
    ...overrides,
  };
}

describe("实战开局库探索器模型", () => {
  it("默认筛选器按执棋方初始化且默认对手为真人", () => {
    expect(defaultExplorerFilter()).toEqual({
      color: "all",
      opponentType: "human",
      speed: "all",
      source: null,
    });
    expect(defaultExplorerFilter("white")).toEqual({
      color: "white",
      opponentType: "human",
      speed: "all",
      source: null,
    });
    expect(defaultExplorerFilter("black")).toEqual({
      color: "black",
      opponentType: "human",
      speed: "all",
      source: null,
    });
    expect(defaultExplorerFilter(null).color).toBe("all");
  });

  it("查询转换将 all 映射为 null 并按四段 FEN 归一化查询键", () => {
    const filter = {
      color: "all" as const,
      opponentType: "human" as const,
      speed: "blitz" as const,
      source: null,
    };
    const queryA = toPositionExplorerQuery(
      "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1",
      filter,
    );
    const queryB = toPositionExplorerQuery(
      "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 4 12",
      filter,
    );
    expect(queryA).toEqual({
      fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1",
      color: null,
      opponentType: "human",
      speed: "blitz",
      source: null,
      limitGames: 10,
    });
    expect(explorerQueryKey(queryA)).toBe(explorerQueryKey(queryB));

    const queryDifferentFilter = toPositionExplorerQuery(
      queryA.fen,
      { ...filter, color: "white" },
      10,
    );
    expect(explorerQueryKey(queryDifferentFilter)).not.toBe(
      explorerQueryKey(queryA),
    );
  });

  it("胜和负进度条分段在有对局时总和为 100，在无对局时全为 0", () => {
    expect(wdlBarSegments(0, 0, 0)).toEqual({
      winWidth: 0,
      drawWidth: 0,
      lossWidth: 0,
      drawX: 0,
      lossX: 0,
    });

    const seg = wdlBarSegments(2, 1, 1);
    expect(seg.winWidth).toBe(50);
    expect(seg.drawWidth).toBe(25);
    expect(seg.lossWidth).toBe(25);
    expect(seg.drawX).toBe(50);
    expect(seg.lossX).toBe(75);
    expect(seg.winWidth + seg.drawWidth + seg.lossWidth).toBeCloseTo(100, 10);

    const repeating = wdlBarSegments(1, 1, 1);
    expect(
      repeating.winWidth + repeating.drawWidth + repeating.lossWidth,
    ).toBeCloseTo(100, 10);
  });

  it("得分率格式化去掉多余 .0", () => {
    expect(formatScorePercent(0.625)).toBe("62.5%");
    expect(formatScorePercent(0.5)).toBe("50%");
    expect(formatScorePercent(0)).toBe("0%");
    expect(formatScorePercent(1)).toBe("100%");
  });

  it("提取对局对手名称与胜和负结果标签", () => {
    expect(
      opponentInfo(makeGame({ userColor: "white", result: "white" })),
    ).toEqual({
      opponent: "Bob",
      outcome: "win",
      outcomeLabel: "胜",
    });
    expect(
      opponentInfo(makeGame({ userColor: "white", result: "black" })),
    ).toEqual({
      opponent: "Bob",
      outcome: "loss",
      outcomeLabel: "负",
    });
    expect(
      opponentInfo(makeGame({ userColor: "black", result: "black" })),
    ).toEqual({
      opponent: "Alice",
      outcome: "win",
      outcomeLabel: "胜",
    });
    expect(
      opponentInfo(makeGame({ userColor: "black", result: "draw" })),
    ).toEqual({
      opponent: "Alice",
      outcome: "draw",
      outcomeLabel: "和",
    });
    expect(
      opponentInfo(makeGame({ userColor: "white", result: "unknown" })),
    ).toEqual({
      opponent: "Bob",
      outcome: "unknown",
      outcomeLabel: "—",
    });
    expect(
      opponentInfo(makeGame({ userColor: null, result: "white" })),
    ).toEqual({
      opponent: "Alice vs Bob",
      outcome: "unknown",
      outcomeLabel: "—",
    });
    expect(
      opponentInfo(makeGame({ userColor: null, result: "draw" })),
    ).toEqual({
      opponent: "Alice vs Bob",
      outcome: "draw",
      outcomeLabel: "和",
    });
  });

  it("正确解析 UCI 招法并拒绝非法输入", () => {
    expect(parseUciMove("e2e4")).toEqual({ from: "e2", to: "e4" });
    expect(parseUciMove("e7e8q")).toEqual({
      from: "e7",
      to: "e8",
      promotion: "q",
    });
    expect(parseUciMove(" a7a8N ")).toEqual({
      from: "a7",
      to: "a8",
      promotion: "n",
    });
    expect(parseUciMove("e4")).toBeNull();
    expect(parseUciMove("e2e9")).toBeNull();
    expect(parseUciMove("@fen")).toBeNull();
  });

  it("请求控制器防竞态：取消后忽略迟到成功或失败，乱序完成不会覆盖新结果", async () => {
    const first = deferred<PositionExplorerResult>();
    const second = deferred<PositionExplorerResult>();
    const states: ExplorerRequestState[] = [];
    const fetcher = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const queryA = toPositionExplorerQuery(
      "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
      defaultExplorerFilter(),
    );
    const queryB = toPositionExplorerQuery(
      "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1",
      defaultExplorerFilter(),
    );

    const cancelA = startPositionExplorerQuery(
      queryA,
      (s) => states.push(s),
      null,
      fetcher,
    );
    expect(states.at(-1)?.kind).toBe("loading");

    cancelA();
    const cancelB = startPositionExplorerQuery(
      queryB,
      (s) => states.push(s),
      null,
      fetcher,
    );

    second.resolve(sampleResult(8));
    await flushMicrotasks();
    expect(states.at(-1)).toEqual({
      kind: "ready",
      key: explorerQueryKey(queryB),
      data: sampleResult(8),
    });

    first.resolve(sampleResult(2));
    await flushMicrotasks();
    expect(states.at(-1)?.key).toBe(explorerQueryKey(queryB));
    cancelB();
  });

  it("请求出错时发出 error 状态并在取消后忽略迟到错误", async () => {
    const failed = deferred<PositionExplorerResult>();
    const cancelled = deferred<PositionExplorerResult>();
    const states: ExplorerRequestState[] = [];
    const fetcher = vi
      .fn()
      .mockReturnValueOnce(failed.promise)
      .mockReturnValueOnce(cancelled.promise);

    const prev = sampleResult(4);
    const query = toPositionExplorerQuery(
      "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
      defaultExplorerFilter(),
    );

    const stop1 = startPositionExplorerQuery(
      query,
      (s) => states.push(s),
      prev,
      fetcher,
    );
    failed.reject(new Error("数据库繁忙"));
    await flushMicrotasks();
    expect(states.at(-1)).toEqual({
      kind: "error",
      key: explorerQueryKey(query),
      message: "数据库繁忙",
      previous: prev,
    });
    stop1();

    const beforeCancelCount = states.length;
    const stop2 = startPositionExplorerQuery(
      query,
      (s) => states.push(s),
      null,
      fetcher,
    );
    expect(states.length).toBe(beforeCancelCount + 1);
    stop2();
    cancelled.reject(new Error("迟到的错误"));
    await flushMicrotasks();
    expect(states.length).toBe(beforeCancelCount + 1);
  });
});
