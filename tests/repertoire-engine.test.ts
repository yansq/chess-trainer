import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Chess } from "chess.js";
import { startPositionAnalysis } from "../src/features/analysis/engine-analysis";
import {
  createPositionEngineController,
  type PositionEngineState,
} from "../src/features/repertoire/position-engine";
import type { PositionAnalysis } from "../src/features/analysis/engine-analysis";
import type { EngineAnalysis } from "../src/shared/api";

function makeAnalysis(fen: string, cp = 25): EngineAnalysis {
  return {
    fen,
    variations: [
      {
        rank: 1,
        depth: 12,
        scoreType: "cp",
        scoreValue: cp,
        pv: ["e2e4", "e7e5"],
      },
    ],
  };
}

describe("开局库按需引擎分析控制器", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("默认关闭时同步 disabled 不会启动分析或触发回调", () => {
    const states: PositionEngineState[] = [];
    const starter = vi.fn(() => vi.fn());
    const controller = createPositionEngineController(
      (s) => states.push(s),
      starter,
    );

    controller.sync({ enabled: false, fen: "FEN_A" });
    expect(starter).not.toHaveBeenCalled();
    expect(states).toEqual([]);
  });

  it("开启后启动当前局面分析，关闭时取消进行中的搜索并丢弃迟到更新", () => {
    const states: PositionEngineState[] = [];
    const stopA = vi.fn();
    let emitA!: (state: PositionAnalysis) => void;
    const starter = vi.fn((fen: string, onChange: (s: PositionAnalysis) => void) => {
      emitA = onChange;
      onChange({ fen, analysis: null, status: "分析中…" });
      return stopA;
    });

    const controller = createPositionEngineController(
      (s) => states.push(s),
      starter,
    );

    controller.sync({ enabled: true, fen: "FEN_A" });
    expect(starter).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toEqual({
      kind: "active",
      fen: "FEN_A",
      analysis: null,
      status: "分析中…",
    });

    controller.sync({ enabled: false, fen: "FEN_A" });
    expect(stopA).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toEqual({ kind: "disabled" });

    const countBeforeLate = states.length;
    emitA({ fen: "FEN_A", analysis: makeAnalysis("FEN_A"), status: "" });
    expect(states.length).toBe(countBeforeLate);
  });

  it("快速切换局面会取消旧搜索并忽略旧局面的迟到回调", () => {
    const states: PositionEngineState[] = [];
    const stops: ReturnType<typeof vi.fn>[] = [];
    const emitters = new Map<string, (state: PositionAnalysis) => void>();

    const starter = vi.fn((fen: string, onChange: (s: PositionAnalysis) => void) => {
      const stop = vi.fn();
      stops.push(stop);
      emitters.set(fen, onChange);
      onChange({ fen, analysis: null, status: "分析中…" });
      return stop;
    });

    const controller = createPositionEngineController(
      (s) => states.push(s),
      starter,
    );

    controller.sync({ enabled: true, fen: "FEN_A" });
    controller.sync({ enabled: true, fen: "FEN_B" });

    expect(stops[0]).toHaveBeenCalledTimes(1);
    expect(stops[1]).not.toHaveBeenCalled();

    emitters.get("FEN_A")?.({
      fen: "FEN_A",
      analysis: makeAnalysis("FEN_A"),
      status: "",
    });
    expect(states.at(-1)).toEqual({
      kind: "active",
      fen: "FEN_B",
      analysis: null,
      status: "分析中…",
    });

    emitters.get("FEN_B")?.({
      fen: "FEN_B",
      analysis: makeAnalysis("FEN_B", 40),
      status: "",
    });
    expect(states.at(-1)).toEqual({
      kind: "active",
      fen: "FEN_B",
      analysis: makeAnalysis("FEN_B", 40),
      status: "",
    });
  });

  it("相同 FEN 在已开启状态下不会重复重启分析", () => {
    const states: PositionEngineState[] = [];
    const starter = vi.fn((fen: string, onChange: (s: PositionAnalysis) => void) => {
      onChange({ fen, analysis: null, status: "分析中…" });
      return vi.fn();
    });

    const controller = createPositionEngineController(
      (s) => states.push(s),
      starter,
    );

    controller.sync({ enabled: true, fen: "FEN_A" });
    controller.sync({ enabled: true, fen: "FEN_A" });
    expect(starter).toHaveBeenCalledTimes(1);
  });

  it("透传将死终局评分与未配置 Stockfish 路径状态", async () => {
    const mateChess = new Chess();
    for (const move of ["f3", "e5", "g4", "Qh4#"]) mateChess.move(move);
    const mateFen = mateChess.fen();

    const states: PositionEngineState[] = [];
    const mockApi = {
      getSetting: vi.fn(async () => null),
      engineAnalyze: vi.fn(),
      engineStop: vi.fn(async () => {}),
    };

    const controller = createPositionEngineController(
      (s) => states.push(s),
      (fen, onChange) => startPositionAnalysis(fen, onChange, mockApi),
    );

    controller.sync({ enabled: true, fen: mateFen });
    expect(states.at(-1)).toEqual({
      kind: "active",
      fen: mateFen,
      status: "",
      analysis: {
        fen: mateFen,
        variations: [
          { rank: 1, depth: 0, scoreType: "mate", scoreValue: 0, pv: [] },
        ],
      },
    });
    expect(mockApi.getSetting).not.toHaveBeenCalled();

    const normalFen = new Chess().fen();
    controller.sync({ enabled: true, fen: normalFen });
    await vi.advanceTimersByTimeAsync(180);
    expect(states.at(-1)).toEqual({
      kind: "active",
      fen: normalFen,
      analysis: null,
      status: "请在设置中配置 Stockfish 路径",
    });
    expect(mockApi.engineAnalyze).not.toHaveBeenCalled();
  });

  it("dispose 会取消活动搜索并阻止后续同步与迟到更新", () => {
    const states: PositionEngineState[] = [];
    const stop = vi.fn();
    let emit!: (state: PositionAnalysis) => void;

    const starter = vi.fn((fen: string, onChange: (s: PositionAnalysis) => void) => {
      emit = onChange;
      onChange({ fen, analysis: null, status: "分析中…" });
      return stop;
    });

    const controller = createPositionEngineController(
      (s) => states.push(s),
      starter,
    );

    controller.sync({ enabled: true, fen: "FEN_A" });
    const countBeforeDispose = states.length;
    controller.dispose();
    expect(stop).toHaveBeenCalledTimes(1);

    emit({ fen: "FEN_A", analysis: makeAnalysis("FEN_A"), status: "" });
    controller.sync({ enabled: true, fen: "FEN_B" });
    expect(states.length).toBe(countBeforeDispose);
    expect(starter).toHaveBeenCalledTimes(1);
  });
});
