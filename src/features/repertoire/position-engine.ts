import type { EngineAnalysis } from "../../shared/api";
import {
  startPositionAnalysis,
  type PositionAnalysis,
} from "../analysis/engine-analysis";

export type PositionEngineState =
  | { kind: "disabled" }
  | {
      kind: "active";
      fen: string;
      analysis: EngineAnalysis | null;
      status: string;
    };

export type PositionAnalysisStarter = (
  fen: string,
  onChange: (state: PositionAnalysis) => void,
) => () => void;

export interface PositionEngineController {
  sync: (input: { enabled: boolean; fen: string }) => void;
  dispose: () => void;
}

export function createPositionEngineController(
  onChange: (state: PositionEngineState) => void,
  startAnalysis: PositionAnalysisStarter = startPositionAnalysis,
): PositionEngineController {
  let state: PositionEngineState = { kind: "disabled" };
  let stopCurrent: (() => void) | null = null;
  let activeToken = 0;
  let disposed = false;

  function stopSearch() {
    activeToken += 1;
    if (stopCurrent) {
      const stop = stopCurrent;
      stopCurrent = null;
      stop();
    }
  }

  return {
    sync({ enabled, fen }) {
      if (disposed) return;

      if (!enabled) {
        if (state.kind === "disabled") return;
        stopSearch();
        state = { kind: "disabled" };
        onChange(state);
        return;
      }

      if (state.kind === "active" && state.fen === fen) {
        return;
      }

      stopSearch();
      const token = activeToken;
      let emitted = false;
      state = {
        kind: "active",
        fen,
        analysis: null,
        status: "",
      };

      stopCurrent = startAnalysis(fen, (next) => {
        if (disposed || token !== activeToken) return;
        emitted = true;
        state = {
          kind: "active",
          fen: next.fen,
          analysis: next.analysis,
          status: next.status,
        };
        onChange(state);
      });

      if (!emitted && !disposed && token === activeToken) {
        onChange(state);
      }
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      stopSearch();
      state = { kind: "disabled" };
    },
  };
}
