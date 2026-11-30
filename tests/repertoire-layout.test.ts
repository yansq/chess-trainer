import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clampRepertoireColumnWidths,
  DEFAULT_LEFT_WIDTH,
  DEFAULT_RIGHT_WIDTH,
  loadRepertoireColumnWidths,
  MIN_CENTER_WIDTH,
  MIN_LEFT_WIDTH,
  MIN_RIGHT_WIDTH,
  REPERTOIRE_LAYOUT_STORAGE_KEY,
  RESIZER_WIDTH,
  resizeRepertoireColumn,
  saveRepertoireColumnWidths,
} from "../src/features/repertoire/layout";

function installMockStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
  vi.stubGlobal("localStorage", storage);
  return { store, storage };
}

describe("开局库三栏布局", () => {
  beforeEach(() => {
    installMockStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("默认右栏宽度窄于左栏与原均衡比例", () => {
    expect(DEFAULT_RIGHT_WIDTH).toBeLessThan(DEFAULT_LEFT_WIDTH);
    expect(DEFAULT_RIGHT_WIDTH).toBe(220);
    expect(DEFAULT_LEFT_WIDTH).toBe(280);
  });

  it("钳制宽度时保留最小左栏、右栏与中间棋盘空间", () => {
    expect(clampRepertoireColumnWidths({ left: 80, right: 90 }, 1200)).toEqual({
      left: MIN_LEFT_WIDTH,
      right: MIN_RIGHT_WIDTH,
    });

    const width = 900;
    const clamped = clampRepertoireColumnWidths(
      { left: 520, right: 420 },
      width,
    );
    expect(clamped.left).toBeGreaterThanOrEqual(MIN_LEFT_WIDTH);
    expect(clamped.right).toBeGreaterThanOrEqual(MIN_RIGHT_WIDTH);
    const center = width - 2 * RESIZER_WIDTH - clamped.left - clamped.right;
    expect(center).toBeGreaterThanOrEqual(MIN_CENTER_WIDTH);
  });

  it("容器极窄时按比例收缩两侧栏且不溢出", () => {
    const width = 500;
    const clamped = clampRepertoireColumnWidths(
      { left: DEFAULT_LEFT_WIDTH, right: DEFAULT_RIGHT_WIDTH },
      width,
    );
    expect(clamped.left).toBeGreaterThan(0);
    expect(clamped.right).toBeGreaterThan(0);
    expect(clamped.left + clamped.right + 2 * RESIZER_WIDTH + MIN_CENTER_WIDTH).toBeLessThanOrEqual(
      width,
    );

    expect(
      clampRepertoireColumnWidths(
        { left: DEFAULT_LEFT_WIDTH, right: DEFAULT_RIGHT_WIDTH },
        200,
      ),
    ).toEqual({ left: 0, right: 0 });
  });

  it("未测量宽度和非法数值时安全回退", () => {
    expect(
      clampRepertoireColumnWidths(
        { left: Number.NaN, right: Number.POSITIVE_INFINITY },
        0,
      ),
    ).toEqual({
      left: DEFAULT_LEFT_WIDTH,
      right: DEFAULT_RIGHT_WIDTH,
    });
  });

  it("拖拽左右分隔条时只调整对应栏并锁定最小与最大边界", () => {
    const start = { left: 280, right: 220 };
    const containerWidth = 1000;
    const available = containerWidth - 2 * RESIZER_WIDTH;

    expect(
      resizeRepertoireColumn(start, "left", 80, containerWidth),
    ).toEqual({ left: 360, right: 220 });

    const leftMin = resizeRepertoireColumn(start, "left", -400, containerWidth);
    expect(leftMin).toEqual({ left: MIN_LEFT_WIDTH, right: 220 });

    const leftMax = resizeRepertoireColumn(start, "left", 800, containerWidth);
    expect(leftMax).toEqual({
      left: available - MIN_CENTER_WIDTH - 220,
      right: 220,
    });

    expect(
      resizeRepertoireColumn(start, "right", -75, containerWidth),
    ).toEqual({ left: 280, right: 295 });

    const rightMin = resizeRepertoireColumn(
      start,
      "right",
      400,
      containerWidth,
    );
    expect(rightMin).toEqual({ left: 280, right: MIN_RIGHT_WIDTH });

    const rightMax = resizeRepertoireColumn(
      start,
      "right",
      -800,
      containerWidth,
    );
    expect(rightMax).toEqual({
      left: 280,
      right: available - MIN_CENTER_WIDTH - 280,
    });
  });

  it("持久化读写布局宽度并在存储缺失或损坏时回退默认值", () => {
    expect(loadRepertoireColumnWidths()).toEqual({
      left: DEFAULT_LEFT_WIDTH,
      right: DEFAULT_RIGHT_WIDTH,
    });

    saveRepertoireColumnWidths({ left: 312, right: 196 });
    expect(loadRepertoireColumnWidths()).toEqual({ left: 312, right: 196 });

    for (const bad of [
      "not-json",
      JSON.stringify({ left: "280", right: 220 }),
      JSON.stringify({ left: null, right: 220 }),
      JSON.stringify({ left: -50, right: 220 }),
    ]) {
      localStorage.setItem(REPERTOIRE_LAYOUT_STORAGE_KEY, bad);
      expect(loadRepertoireColumnWidths()).toEqual({
        left: DEFAULT_LEFT_WIDTH,
        right: DEFAULT_RIGHT_WIDTH,
      });
    }
  });
});
