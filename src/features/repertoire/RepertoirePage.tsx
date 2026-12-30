import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Box,
  Button,
  Card,
  Dialog,
  Flex,
  Heading,
  IconButton,
  SegmentedControl,
  Switch,
  Text,
  TextArea,
  TextField,
} from "@radix-ui/themes";
import { Chess, type Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  RotateCcw,
  Download,
  Upload,
  Plus,
  ArrowRight,
} from "lucide-react";
import { CopyFenButton } from "../../shared/ui/CopyFenButton";
import { Select } from "../../shared/ui/select";
import { classifyOpening } from "../../shared/chess/openings";
import { uciLineToSan } from "../../shared/chess/moves";
import {
  parseRepertoireJumpState,
  type AnalysisRestoreState,
  type ReviewRestoreState,
} from "../../shared/navigation";
import type { PositionExplorerGame } from "../../shared/types";
import EvaluationBar from "../analysis/EvaluationBar";
import { positionEvaluation } from "../analysis/evaluation";
import PositionExplorer from "../explorer/PositionExplorer";
import { parseUciMove } from "../explorer/model";
import {
  createPositionEngineController,
  type PositionEngineController,
  type PositionEngineState,
} from "./position-engine";
import { repertoireApi } from "./api";
import {
  clampRepertoireColumnWidths,
  DEFAULT_LEFT_WIDTH,
  DEFAULT_RIGHT_WIDTH,
  loadRepertoireColumnWidths,
  maxRepertoireColumnWidth,
  MIN_LEFT_WIDTH,
  MIN_RIGHT_WIDTH,
  resizeRepertoireColumn,
  saveRepertoireColumnWidths,
  type RepertoireColumnWidths,
} from "./layout";
import RepertoireTree from "./Tree";
import {
  addMove,
  buildTranspositionMap,
  childrenOf,
  deleteBranch,
  endOfLine,
  exportRepertoirePgn,
  moveLabel,
  newRepertoire,
  pathTo,
  positionKey,
  promoteNode,
  type Repertoire,
  type RepertoireSummary,
  type RepertoireTransposition,
} from "./model";
import {
  clearNodeNags,
  formatNagList,
  MOVE_NAGS,
  POSITION_NAGS,
  toggleNodeNag,
  type EditableNagCode,
} from "./nags";

export default function RepertoirePage() {
  const navigateTo = useNavigate();
  const location = useLocation();
  const [initialJump] = useState(() =>
    parseRepertoireJumpState(location.state),
  );
  const initialJumpRef = useRef(initialJump);
  const returnTarget = initialJump?.returnTo ?? null;
  const [books, setBooks] = useState<RepertoireSummary[]>([]);
  const [book, setBook] = useState<Repertoire | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const working = useRef(true);
  const [message, setMessage] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [flipped, setFlipped] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [promotion, setPromotion] = useState<{
    from: string;
    to: string;
  } | null>(null);
  const [dialog, setDialog] = useState<"new" | "import" | "rename" | null>(
    null,
  );
  const [name, setName] = useState("");
  const [side, setSide] = useState<"white" | "black">("white");
  const [initialFen, setInitialFen] = useState("");
  const [pgn, setPgn] = useState("");
  const [confirmation, setConfirmation] = useState<
    { nodeId: string } | { book: true } | null
  >(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [rightTab, setRightTab] = useState<"line" | "note" | "explorer">(
    "line",
  );
  const [engineEnabled, setEngineEnabled] = useState(false);
  const [engineState, setEngineState] = useState<PositionEngineState>({
    kind: "disabled",
  });
  const engineControllerRef = useRef<PositionEngineController | null>(null);
  const columnsRef = useRef<HTMLDivElement>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [columnWidths, setColumnWidths] = useState<RepertoireColumnWidths>(
    loadRepertoireColumnWidths,
  );
  const [draggingHandle, setDraggingHandle] = useState<"left" | "right" | null>(
    null,
  );
  const effectiveWidths = useMemo(
    () => clampRepertoireColumnWidths(columnWidths, containerWidth),
    [columnWidths, containerWidth],
  );
  const path = useMemo(
    () => (book ? pathTo(book, currentId) : []),
    [book, currentId],
  );
  const transpositions = useMemo(
    () =>
      book
        ? buildTranspositionMap(book)
        : new Map<string, RepertoireTransposition>(),
    [book],
  );
  const currentTransposition = currentId
    ? transpositions.get(currentId)
    : undefined;
  const current = path.at(-1);
  const lastMoveTarget =
    current && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(current.uci)
      ? current.uci.slice(2, 4)
      : null;
  const fen = current?.fenAfter ?? book?.initialFen ?? new Chess().fen();
  const key = positionKey(fen);
  const explorerRepertoireUcis = useMemo(() => {
    const ucis = new Set<string>();
    if (!book) return ucis;
    for (const node of book.nodes) {
      if (node.uci !== "@fen" && positionKey(node.fenBefore) === key) {
        ucis.add(node.uci);
      }
    }
    return ucis;
  }, [book, key]);
  const engine =
    engineState.kind === "active" && engineState.fen === fen
      ? engineState.analysis
      : null;
  const engineStatus =
    engineState.kind === "active" && engineState.fen === fen
      ? engineState.status
      : "";
  const evaluation = positionEvaluation(fen, engine);
  const engineVariations = useMemo(
    () =>
      engine && engine.fen === fen
        ? engine.variations.slice(0, 3).map((variation) => ({
            ...variation,
            sanLine: uciLineToSan(engine.fen, variation.pv),
          }))
        : null,
    [engine, fen],
  );
  useEffect(() => {
    const controller = createPositionEngineController(setEngineState);
    engineControllerRef.current = controller;
    return () => {
      engineControllerRef.current = null;
      controller.dispose();
    };
  }, []);
  const hasBook = book !== null;
  useEffect(() => {
    engineControllerRef.current?.sync({
      enabled: engineEnabled && hasBook,
      fen,
    });
  }, [engineEnabled, hasBook, fen]);
  const draft = drafts[key] ?? book?.notes[key] ?? "";
  const dirty = Object.keys(drafts).some(
    (k) =>
      drafts[k] !== book?.notes[k] && !(drafts[k] === "" && !book?.notes[k]),
  );
  const bookInitialFen = book?.initialFen;
  const opening = useMemo(
    () =>
      classifyOpening(
        path.length
          ? path
          : bookInitialFen
            ? [{ fenBefore: bookInitialFen, fenAfter: bookInitialFen }]
            : [],
      ),
    [path, bookInitialFen],
  );
  useEffect(() => {
    let active = true;
    const jumpState = initialJumpRef.current;
    void repertoireApi
      .list()
      .then(async (list) => {
        if (!active) return;
        setBooks(list);
        const targetSummary =
          (jumpState
            ? list.find((item) => item.id === jumpState.targetBookId)
            : undefined) ?? list[0];
        if (targetSummary) {
          const loaded = await repertoireApi.get(targetSummary.id);
          if (active) {
            setBook(loaded);
            setFlipped(loaded.side === "black");
            if (
              jumpState &&
              loaded.id === jumpState.targetBookId &&
              (jumpState.targetNodeId === null ||
                loaded.nodes.some((n) => n.id === jumpState.targetNodeId))
            ) {
              setCurrentId(jumpState.targetNodeId);
            }
          }
        }
      })
      .catch((e) => {
        if (active) setMessage(String(e));
      })
      .finally(() => {
        if (active) {
          working.current = false;
          setBusy(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const onLeaveClick = useEffectEvent((event: MouseEvent) => {
    if (
      !dirty ||
      !book ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey ||
      !(event.target instanceof Element)
    )
      return;
    const link = event.target.closest("a[href]");
    const href = link?.getAttribute("href");
    if (!href?.startsWith("/") || href === window.location.pathname) return;
    event.preventDefault();
    event.stopPropagation();
    void save(book).then((saved) => {
      if (saved) navigateTo(href);
    });
  });
  useEffect(() => {
    if (!dirty || !hasBook) return;
    document.addEventListener("click", onLeaveClick, true);
    return () => document.removeEventListener("click", onLeaveClick, true);
  }, [dirty, hasBook]);
  useEffect(() => {
    const element = columnsRef.current;
    if (!element) return;
    const updateWidth = () => setContainerWidth(element.clientWidth);
    const frame = requestAnimationFrame(updateWidth);
    if (typeof ResizeObserver === "undefined") {
      return () => cancelAnimationFrame(frame);
    }
    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [hasBook]);
  useEffect(() => () => dragCleanupRef.current?.(), []);
  function withDrafts(next: Repertoire) {
    return { ...next, notes: { ...next.notes, ...drafts } };
  }
  async function save(
    next: Repertoire,
    includeDrafts = true,
  ): Promise<Repertoire | null> {
    if (working.current) return null;
    working.current = true;
    setBusy(true);
    setMessage("");
    try {
      const saved = await repertoireApi.save(
        includeDrafts && next.id === book?.id ? withDrafts(next) : next,
      );
      setBook(saved);
      setDrafts({});
      setBooks((prior) =>
        [
          ...prior.filter((b) => b.id !== saved.id),
          {
            id: saved.id,
            name: saved.name,
            side: saved.side,
            count: saved.nodes.length,
            revision: saved.revision,
          },
        ].sort((a, b) => a.name.localeCompare(b.name)),
      );
      return saved;
    } catch (error) {
      setMessage(`保存失败：${String(error)}`);
      return null;
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function go(id: string | null) {
    if (working.current) return;
    if (dirty && book && !(await save(book))) return;
    setCurrentId(id);
    setSelected(null);
    setPromotion(null);
  }
  async function returnToOrigin() {
    if (!returnTarget || working.current) return;
    if (dirty && book && !(await save(book))) return;
    switch (returnTarget.kind) {
      case "analysis":
        navigateTo(`/analysis/${encodeURIComponent(returnTarget.gameId)}`, {
          state: {
            restoreMoveId: returnTarget.moveId,
          } satisfies AnalysisRestoreState,
        });
        return;
      case "review":
        navigateTo("/review", {
          state: returnTarget.snapshot satisfies ReviewRestoreState,
        });
        return;
      default: {
        const _exhaustive: never = returnTarget;
        return _exhaustive;
      }
    }
  }
  async function openExplorerGame(target: PositionExplorerGame) {
    if (working.current || !book) return;
    if (dirty && !(await save(book))) return;
    navigateTo(`/analysis/${encodeURIComponent(target.gameId)}`, {
      state: {
        restoreMoveId: target.moveId,
      } satisfies AnalysisRestoreState,
    });
  }
  async function switchBook(id: string) {
    if (working.current || !id || id === book?.id) return;
    if (dirty && book && !(await save(book))) return;
    working.current = true;
    setBusy(true);
    try {
      const loaded = await repertoireApi.get(id);
      setBook(loaded);
      setDrafts({});
      setCurrentId(null);
      setSelected(null);
      setPromotion(null);
      setFlipped(loaded.side === "black");
      setMessage("");
    } catch (e) {
      setMessage(String(e));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  function navigate(direction: "start" | "back" | "next" | "end") {
    if (!book) return;
    let id = currentId;
    if (direction === "start") id = null;
    if (direction === "back") id = current?.parentId ?? null;
    if (direction === "next")
      id =
        childrenOf(book, currentId)[0]?.id ??
        currentTransposition?.nextNodeId ??
        currentId;
    if (direction === "end") id = endOfLine(book, currentId);
    void go(id);
  }
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      event.isComposing ||
      dialog ||
      confirmation ||
      busy
    )
      return;
    if (
      event.target instanceof HTMLElement &&
      event.target.closest(
        'input,textarea,select,[contenteditable="true"],[role="dialog"],[role="menu"],[role="combobox"],[role="separator"]',
      )
    )
      return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      navigate(event.key === "ArrowLeft" ? "back" : "next");
    }
  });
  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  function play(from: string, to: string, promote?: string) {
    if (!book || working.current) return false;
    const chess = new Chess(fen);
    const candidate = chess
      .moves({ verbose: true })
      .filter((m) => m.from === from && m.to === to);
    if (!candidate.length) return false;
    if (candidate.some((m) => m.promotion) && !promote) {
      setPromotion({ from, to });
      return false;
    }
    try {
      const next = addMove(
        book,
        currentTransposition?.targetNodeId ?? currentId,
        from,
        to,
        promote ?? "q",
      );
      const previousId = currentId;
      setCurrentId(next.node.id);
      setSelected(null);
      setPromotion(null);
      if (next.book === book) {
        if (dirty)
          void save(book).then((saved) => {
            if (!saved) setCurrentId(previousId);
          });
        return true;
      }
      // Accept the move immediately. The board must not snap back while a
      // large repertoire is persisted, or animate the same drop a second time.
      setBook(next.book);
      working.current = true;
      setBusy(true);
      setMessage("");
      void repertoireApi
        .addMove(book.id, book.revision, next.node, drafts)
        .then((revision) => {
          setBook({
            ...next.book,
            notes: { ...next.book.notes, ...drafts },
            revision,
          });
          setDrafts({});
          setBooks((prior) =>
            prior.map((item) =>
              item.id === book.id
                ? { ...item, count: next.book.nodes.length, revision }
                : item,
            ),
          );
        })
        .catch((error) => {
          setBook(book);
          setCurrentId(previousId);
          setMessage(`保存失败，已回退此步：${String(error)}`);
        })
        .finally(() => {
          working.current = false;
          setBusy(false);
        });
      return true;
    } catch (e) {
      setMessage(String(e));
    }
    return false;
  }
  function click(square: string) {
    if (!book || busy || working.current) return;
    if (selected && square !== selected) {
      void play(selected, square);
      setSelected(null);
      return;
    }
    const piece = new Chess(fen).get(square as Square);
    setSelected(piece?.color === fen.split(" ")[1] ? square : null);
  }
  function openDialog(kind: "new" | "import" | "rename") {
    if (dirty) {
      setMessage("请先保存当前局面评注，再进行此操作。");
      return;
    }
    setMessage("");
    setName(kind === "rename" ? (book?.name ?? "") : "");
    setSide(book?.side ?? "white");
    setPgn("");
    setInitialFen("");
    setDialog(kind);
  }
  function parseInWorker(base: Repertoire, text: string) {
    return new Promise<Repertoire>((resolve, reject) => {
      const worker = new Worker(
        new URL("./import.worker.ts", import.meta.url),
        { type: "module" },
      );
      const timer = window.setTimeout(() => {
        worker.terminate();
        reject(Error("PGN 解析超时，请拆分文件后重试"));
      }, 30000);
      worker.onmessage = (event) => {
        clearTimeout(timer);
        worker.terminate();
        if (event.data.error) reject(Error(event.data.error));
        else resolve(event.data.book);
      };
      worker.onerror = (event) => {
        clearTimeout(timer);
        worker.terminate();
        reject(Error(event.message));
      };
      worker.postMessage({ book: base, text });
    });
  }
  async function submitDialog() {
    if (working.current) return;
    const kind = dialog;
    try {
      if (kind === "rename" && book) {
        if (await save({ ...book, name: name.trim(), side })) setDialog(null);
        return;
      }
      let next =
        kind === "new"
          ? newRepertoire(name, side, initialFen || undefined)
          : book;
      if (!next) return;
      if (pgn.trim()) {
        working.current = true;
        setBusy(true);
        try {
          next = await parseInWorker(next, pgn);
        } finally {
          working.current = false;
          setBusy(false);
        }
      }
      const saved = await save(next);
      if (saved) {
        setCurrentId(null);
        setSelected(null);
        setFlipped(saved.side === "black");
        setDialog(null);
      }
    } catch (e) {
      setMessage(`导入或创建失败：${String(e)}`);
    }
  }
  async function removeConfirmed() {
    if (!book || !confirmation || working.current) return;
    if ("nodeId" in confirmation) {
      const node = book.nodes.find((n) => n.id === confirmation.nodeId);
      const next = deleteBranch(withDrafts(book), confirmation.nodeId);
      if (await save(next, false)) {
        setSelected(null);
        setPromotion(null);
        if (currentId !== null && !next.nodes.some((n) => n.id === currentId))
          setCurrentId(node?.parentId ?? null);
        setConfirmation(null);
      }
      return;
    }
    working.current = true;
    setBusy(true);
    try {
      await repertoireApi.delete(book.id, book.revision);
      const remaining = books.filter((b) => b.id !== book.id);
      setBooks(remaining);
      setBook(null);
      const loaded = remaining[0]
        ? await repertoireApi.get(remaining[0].id)
        : null;
      setBook(loaded);
      setFlipped(loaded?.side === "black");
      setPromotion(null);
      setCurrentId(null);
      setDrafts({});
      setSelected(null);
      setConfirmation(null);
      setMessage("");
    } catch (e) {
      setMessage(`删除失败：${String(e)}`);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function exportPgn() {
    if (!book) return;
    const saved = dirty ? await save(book) : book;
    if (!saved) return;
    try {
      const url = URL.createObjectURL(
        new Blob([exportRepertoirePgn(saved)], {
          type: "application/x-chess-pgn;charset=utf-8",
        }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${saved.name.replace(/[/\\:*?"<>|]/g, "_")}.pgn`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setMessage(`导出失败：${String(error)}`);
    }
  }
  const treeActionsRef = useRef<{
    go: (id: string | null) => void;
    promote: (id: string) => void;
    toggle: (node: Repertoire["nodes"][number]) => void;
    toggleNag: (nodeId: string, code: EditableNagCode) => void;
    clearNags: (nodeId: string) => void;
  }>({
    go: () => {},
    promote: () => {},
    toggle: () => {},
    toggleNag: () => {},
    clearNags: () => {},
  });
  useEffect(() => {
    treeActionsRef.current = {
      go: (id) => void go(id),
      promote: (id) => {
        if (book) void save(promoteNode(book, id));
      },
      toggle: (node) => {
        if (book)
          void save({
            ...book,
            nodes: book.nodes.map((n) =>
              n.id === node.id ? { ...n, disabled: !n.disabled } : n,
            ),
          });
      },
      toggleNag: (nodeId, code) => {
        if (book) {
          const next = toggleNodeNag(book, nodeId, code);
          if (next !== book) void save(next);
        }
      },
      clearNags: (nodeId) => {
        if (book) {
          const next = clearNodeNags(book, nodeId);
          if (next !== book) void save(next);
        }
      },
    };
  });
  const handleTreeSelect = useCallback((id: string | null) => {
    treeActionsRef.current.go(id);
  }, []);
  const handleTreePromote = useCallback((id: string) => {
    treeActionsRef.current.promote(id);
  }, []);
  const handleTreeToggle = useCallback((node: Repertoire["nodes"][number]) => {
    treeActionsRef.current.toggle(node);
  }, []);
  const handleTreeRemove = useCallback((nodeId: string) => {
    setConfirmation({ nodeId });
  }, []);
  const handleTreeToggleNag = useCallback(
    (nodeId: string, code: EditableNagCode) => {
      treeActionsRef.current.toggleNag(nodeId, code);
    },
    [],
  );
  const handleTreeClearNags = useCallback((nodeId: string) => {
    treeActionsRef.current.clearNags(nodeId);
  }, []);
  function startColumnResize(
    handle: "left" | "right",
    event: ReactPointerEvent<HTMLDivElement>,
  ) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    dragCleanupRef.current?.();

    const startX = event.clientX;
    const startWidths = effectiveWidths;
    const widthAtStart = columnsRef.current?.clientWidth ?? containerWidth;
    let latestWidths = startWidths;

    const previousUserSelect = document.body.style.userSelect;
    const previousCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    setDraggingHandle(handle);

    const onPointerMove = (moveEvent: PointerEvent) => {
      const liveWidth = columnsRef.current?.clientWidth ?? widthAtStart;
      latestWidths = resizeRepertoireColumn(
        startWidths,
        handle,
        moveEvent.clientX - startX,
        liveWidth,
      );
      setColumnWidths(latestWidths);
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      document.body.style.userSelect = previousUserSelect;
      document.body.style.cursor = previousCursor;
      setDraggingHandle(null);
      dragCleanupRef.current = null;
    };

    const onPointerUp = () => {
      cleanup();
      saveRepertoireColumnWidths(latestWidths);
    };

    const onPointerCancel = () => {
      cleanup();
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
  }
  function resetColumnWidth(handle: "left" | "right") {
    const liveWidth = columnsRef.current?.clientWidth ?? containerWidth;
    const next = clampRepertoireColumnWidths(
      {
        ...effectiveWidths,
        [handle]:
          handle === "left" ? DEFAULT_LEFT_WIDTH : DEFAULT_RIGHT_WIDTH,
      },
      liveWidth,
    );
    setColumnWidths(next);
    saveRepertoireColumnWidths(next);
  }
  function onResizerKeyDown(
    handle: "left" | "right",
    event: ReactKeyboardEvent<HTMLDivElement>,
  ) {
    if (
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "Home"
    ) {
      return;
    }
    event.preventDefault();
    if (event.key === "Home") {
      resetColumnWidth(handle);
      return;
    }
    const liveWidth = columnsRef.current?.clientWidth ?? containerWidth;
    const next = resizeRepertoireColumn(
      effectiveWidths,
      handle,
      event.key === "ArrowLeft" ? -16 : 16,
      liveWidth,
    );
    setColumnWidths(next);
    saveRepertoireColumnWidths(next);
  }
  function renderResizer(handle: "left" | "right") {
    const value = effectiveWidths[handle];
    const minBase = handle === "left" ? MIN_LEFT_WIDTH : MIN_RIGHT_WIDTH;
    const max = maxRepertoireColumnWidth(
      handle,
      effectiveWidths,
      containerWidth,
    );
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={
          handle === "left" ? "调整左侧招法树宽度" : "调整右侧线路与评注宽度"
        }
        aria-valuenow={value}
        aria-valuemin={Math.min(minBase, value)}
        aria-valuemax={Math.max(value, max)}
        tabIndex={0}
        data-dragging={draggingHandle === handle ? "true" : undefined}
        title="拖动调整宽度，双击恢复默认"
        className="repertoire-resizer"
        onPointerDown={(event) => startColumnResize(handle, event)}
        onDoubleClick={() => resetColumnWidth(handle)}
        onKeyDown={(event) => onResizerKeyDown(handle, event)}
      />
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <Flex
        align="center"
        justify="between"
        wrap="wrap"
        gap="2"
        className="shrink-0"
      >
        <Heading as="h1" size="6">
          开局库
        </Heading>
        <Flex gap="2" wrap="wrap">
          {returnTarget !== null && (
            <Button
              size="1"
              variant="soft"
              disabled={busy}
              onClick={() => void returnToOrigin()}
            >
              <ArrowLeft size={14} />
              {returnTarget.kind === "analysis" ? "返回复盘" : "返回今日训练"}
            </Button>
          )}
          <Button
            size="1"
            variant="soft"
            disabled={busy}
            onClick={() => openDialog("new")}
          >
            <Plus size={14} />
            新建开局库
          </Button>
          <Button
            size="1"
            variant="soft"
            disabled={busy || !book}
            onClick={() => openDialog("import")}
          >
            <Upload size={14} />
            导入 PGN
          </Button>
          <Button
            size="1"
            variant="soft"
            disabled={busy || !book}
            onClick={() => void exportPgn()}
          >
            <Download size={14} />
            导出 PGN
          </Button>
        </Flex>
      </Flex>
      <p
        role="status"
        className="m-0 min-h-5 shrink-0 text-body-sm text-accent-ink"
      >
        {message || (busy ? "正在保存或导入…" : "")}
      </p>
      {!book ? (
        <Card>
          <Text>
            新建一个开局库，或在新建时导入 PGN，开始整理你的开局线路。
          </Text>
        </Card>
      ) : (
        <div
          ref={columnsRef}
          className="grid min-h-0 flex-1 repertoire-columns"
          style={
            {
              "--repertoire-left": `${effectiveWidths.left}px`,
              "--repertoire-right": `${effectiveWidths.right}px`,
            } as CSSProperties
          }
        >
          <Card className="flex min-h-0 flex-col overflow-hidden p-0">
            <div className="shrink-0 border-b border-panel-edge p-2">
              <Select
                label="选择开局库"
                value={book.id}
                disabled={busy}
                options={books.map((b) => ({
                  value: b.id,
                  label: `${b.name} · ${b.side === "white" ? "执白" : "执黑"}`,
                }))}
                onValueChange={(id) => void switchBook(id)}
              />
              <Flex gap="3" align="center" mt="2">
                <Text size="1" color="gray">
                  {book.nodes.length} 个招法
                </Text>
                <Button
                  size="1"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => openDialog("rename")}
                >
                  编辑名称
                </Button>
                <Button
                  size="1"
                  color="red"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    if (dirty) {
                      setMessage("请先保存评注。");
                      return;
                    }
                    setConfirmation({ book: true });
                  }}
                >
                  删除库
                </Button>
              </Flex>
            </div>
            <RepertoireTree
              key={book.id}
              book={book}
              currentId={currentId}
              busy={busy}
              select={handleTreeSelect}
              promote={handleTreePromote}
              toggle={handleTreeToggle}
              remove={handleTreeRemove}
              toggleNag={handleTreeToggleNag}
              clearNags={handleTreeClearNags}
            />
          </Card>
          {renderResizer("left")}
          <section className="min-h-0 min-w-0 container-size">
            <div
              className={`relative mx-auto flex flex-col gap-2 ${engineEnabled ? "w-repertoire-board-evaluation" : "w-repertoire-board"}`}
            >
              <Flex align="stretch" gap="2">
                {engineEnabled && (
                  <EvaluationBar
                    fen={fen}
                    analysis={engine}
                    flipped={flipped}
                  />
                )}
                <div className="min-w-0 flex-1 overflow-hidden rounded-nav border-4 border-board-frame">
                  <Chessboard
                    options={{
                      id: "repertoire-board",
                      position: fen,
                      boardOrientation: flipped ? "black" : "white",
                      allowDragging: !busy,
                      dragActivationDistance: 5,
                      canDragPiece: ({ piece }) =>
                        !busy && piece.pieceType[0] === fen.split(" ")[1],
                      onSquareClick: ({ square }) => click(square),
                      onPieceDrag: () => setSelected(null),
                      onPieceDrop: ({ sourceSquare, targetSquare }) => {
                        return targetSquare
                          ? play(sourceSquare, targetSquare)
                          : false;
                      },
                      squareStyles: {
                        ...(lastMoveTarget
                          ? {
                              [lastMoveTarget]: {
                                backgroundColor: "var(--color-board-selected)",
                              },
                            }
                          : {}),
                        ...(selected
                          ? {
                              [selected]: {
                                backgroundColor: "var(--color-board-selected)",
                              },
                            }
                          : {}),
                      },
                      darkSquareStyle: {
                        backgroundColor: "var(--color-board-dark)",
                      },
                      lightSquareStyle: {
                        backgroundColor: "var(--color-board-light)",
                      },
                    }}
                  />
                </div>
              </Flex>
              {promotion && (
                <Flex
                  className="absolute inset-x-0 bottom-0 bg-panel p-3"
                  gap="2"
                  wrap="wrap"
                  role="group"
                  aria-label="选择升变棋子"
                >
                  {[
                    ["q", "后"],
                    ["r", "车"],
                    ["b", "象"],
                    ["n", "马"],
                  ].map(([piece, label]) => (
                    <Button
                      key={piece}
                      size="1"
                      onClick={() =>
                        void play(promotion.from, promotion.to, piece)
                      }
                    >
                      {label}
                    </Button>
                  ))}
                  <Button
                    size="1"
                    variant="soft"
                    onClick={() => setPromotion(null)}
                  >
                    取消
                  </Button>
                </Flex>
              )}
              <Flex
                justify="center"
                align="center"
                gap="2"
                className="shrink-0"
              >
                <IconButton
                  aria-label="回到开局"
                  size="1"
                  variant="soft"
                  disabled={busy}
                  onClick={() => navigate("start")}
                >
                  <ChevronsLeft size={16} />
                </IconButton>
                <IconButton
                  aria-label="上一步"
                  size="1"
                  variant="soft"
                  disabled={busy}
                  onClick={() => navigate("back")}
                >
                  <ChevronLeft size={16} />
                </IconButton>
                <Text size="1">
                  {path.filter((node) => node.uci !== "@fen").length} 步
                </Text>
                <IconButton
                  aria-label="下一步"
                  size="1"
                  variant="soft"
                  disabled={busy}
                  onClick={() => navigate("next")}
                >
                  <ChevronRight size={16} />
                </IconButton>
                <IconButton
                  aria-label="到线路末尾"
                  size="1"
                  variant="soft"
                  disabled={busy}
                  onClick={() => navigate("end")}
                >
                  <ChevronsRight size={16} />
                </IconButton>
                <IconButton
                  aria-label="翻转棋盘"
                  size="1"
                  variant="soft"
                  onClick={() => setFlipped((v) => !v)}
                >
                  <RotateCcw size={16} />
                </IconButton>
                <CopyFenButton
                  fen={fen}
                  variant="soft"
                  onError={setMessage}
                />
              </Flex>
              <Text size="1" color="gray" align="center">
                在棋盘上走棋自动保存 · ← / → 导航
              </Text>
            </div>
          </section>
          {renderResizer("right")}
          <section className="flex min-h-0 min-w-0 flex-col gap-3">
            <Card className="shrink-0 overflow-hidden p-0">
              <Flex
                align="center"
                gap="2"
                px="3"
                py="2"
                className={
                  engineEnabled
                    ? "border-b border-panel-edge text-body-sm font-bold"
                    : "text-body-sm font-bold"
                }
              >
                <span className="shrink-0">Stockfish 评估</span>
                <Switch
                  size="1"
                  aria-label="启用引擎分析"
                  checked={engineEnabled}
                  onCheckedChange={setEngineEnabled}
                />
                {engineEnabled && (
                  <span
                    className="shrink-0 tabular-nums text-accent-ink"
                    aria-label="当前局面评分"
                    title={evaluation?.description ?? "当前局面暂无引擎评分"}
                  >
                    {evaluation?.label ?? "—"}
                  </span>
                )}
                {engineEnabled && engineStatus && engine && (
                  <span className="min-w-0 truncate text-xs font-normal text-engine-muted">
                    {engineStatus}
                  </span>
                )}
              </Flex>
              {engineEnabled && (
                <Box
                  p="2"
                  className="max-h-36 overflow-auto overscroll-contain text-body-sm"
                >
                  {engineVariations ? (
                    <ol
                      className="m-0 w-full list-none divide-y divide-control-edge p-0"
                      aria-label="推荐招法"
                    >
                      {engineVariations.map((variation) => {
                        const { sanLine } = variation;
                        const uci = variation.pv[0];
                        const parsed = uci ? parseUciMove(uci) : null;
                        return (
                          <li key={variation.rank}>
                            <Button
                              size="1"
                              variant="ghost"
                              className="m-0 box-border h-auto w-full min-w-0 flex-col items-stretch gap-0.5 px-2 py-1.5 text-left whitespace-normal"
                              aria-label={`走推荐 ${variation.rank}：${sanLine[0] ?? "无可用招法"}`}
                              title={
                                sanLine[0]
                                  ? `在棋盘上走 ${sanLine[0]}`
                                  : undefined
                              }
                              disabled={busy || !sanLine.length || !parsed}
                              onClick={() => {
                                if (parsed) {
                                  void play(
                                    parsed.from,
                                    parsed.to,
                                    parsed.promotion,
                                  );
                                }
                              }}
                            >
                              <Flex align="center" gap="2" className="min-w-0">
                                <span>
                                  {variation.rank} · {sanLine[0] ?? "—"}
                                </span>
                                <strong className="tabular-nums text-accent-ink">
                                  {variation.scoreType === "mate"
                                    ? `M${variation.scoreValue}`
                                    : (variation.scoreValue / 100).toFixed(2)}
                                </strong>
                                <span className="ml-auto shrink-0 text-caption text-engine-muted">
                                  深度 {variation.depth}
                                </span>
                              </Flex>
                              <small
                                className="block truncate font-chess-mono text-caption font-normal text-engine-muted"
                                title={sanLine.join(" ")}
                              >
                                {sanLine.join(" ")}
                              </small>
                            </Button>
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <span className="block px-2 py-2 text-xs text-muted">
                      {engineStatus || "请在设置中配置 Stockfish 路径"}
                    </span>
                  )}
                </Box>
              )}
            </Card>
            <div className="repertoire-desktop-switch shrink-0">
              <SegmentedControl.Root
                size="1"
                value={rightTab === "explorer" ? "explorer" : "editor"}
                onValueChange={(value) => {
                  if (value === "explorer") {
                    setRightTab("explorer");
                  } else if (rightTab === "explorer") {
                    setRightTab("line");
                  }
                }}
                aria-label="右侧面板切换"
                className="w-full"
              >
                <SegmentedControl.Item value="editor">
                  线路与评注
                </SegmentedControl.Item>
                <SegmentedControl.Item value="explorer">
                  实战库
                </SegmentedControl.Item>
              </SegmentedControl.Root>
            </div>
            <Flex gap="2" wrap="wrap" className="repertoire-tab-switch shrink-0">
              <Button
                size="1"
                variant={rightTab === "line" ? "solid" : "soft"}
                onClick={() => setRightTab("line")}
              >
                当前线路
              </Button>
              <Button
                size="1"
                variant={rightTab === "note" ? "solid" : "soft"}
                onClick={() => setRightTab("note")}
              >
                局面评注
              </Button>
              <Button
                size="1"
                variant={rightTab === "explorer" ? "solid" : "soft"}
                onClick={() => setRightTab("explorer")}
              >
                实战库
              </Button>
            </Flex>
            <Card
              className={`repertoire-line-panel min-h-0 overflow-auto ${rightTab === "explorer" ? "hidden" : rightTab !== "line" ? "repertoire-tab-hidden" : ""}`}
            >
              <Heading as="h2" size="3">
                当前线路
              </Heading>
              <div
                className="flex flex-wrap items-center gap-x-1 gap-y-0.5 py-2 text-body-sm"
                aria-label="当前开局线路"
              >
                {path.length ? (
                  <>
                    {path.map((node) => {
                      const formattedNags = formatNagList(node.nags);
                      return (
                        <button
                          key={node.id}
                          type="button"
                          disabled={busy}
                          onClick={() => void go(node.id)}
                          aria-label={`跳转到 ${moveLabel(node)}${formattedNags.map((nag) => nag.symbol).join("")}`}
                          aria-current={
                            node.id === currentId ? "step" : undefined
                          }
                          className={`rounded-nav px-1 py-0.5 hover:bg-nav-hover focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50 ${node.id === currentId ? "bg-nav-selected text-nav-selected-ink" : "text-move"}`}
                        >
                          {moveLabel(node)}
                          {formattedNags.map((nag) => (
                            <span
                              key={nag.code}
                              className={`font-semibold ${nag.colorClass}`}
                            >
                              {nag.symbol}
                            </span>
                          ))}
                        </button>
                      );
                    })}
                    {currentTransposition && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void go(currentTransposition.nextNodeId)}
                        aria-label={`转置跳转到 ${currentTransposition.nextMoveLabel}`}
                        title={
                          currentTransposition.continuationCount > 1
                            ? `转置到相同局面，跳转到 ${currentTransposition.nextMoveLabel}（共 ${currentTransposition.continuationCount} 条后续）`
                            : `转置到相同局面，跳转到 ${currentTransposition.nextMoveLabel}`
                        }
                        className="inline-flex items-center gap-0.5 rounded-nav px-1 py-0.5 text-accent-ink transition-colors hover:bg-nav-hover focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
                      >
                        <span>({currentTransposition.nextMoveLabel}</span>
                        <ArrowRight size={11} aria-hidden="true" />
                        <span>)</span>
                      </button>
                    )}
                  </>
                ) : (
                  "初始局面"
                )}
              </div>
              <p className="text-sm text-muted">
                {opening.eco ?? "—"} · {opening.openingName ?? "未知开局"}
              </p>
              {path.some((n) => n.disabled) && (
                <Text size="2" color="gray">
                  当前线路已禁用（仍可浏览与编辑）。
                </Text>
              )}
            </Card>
            <Card
              className={`flex min-h-0 flex-1 flex-col gap-2 overflow-auto ${rightTab === "explorer" ? "hidden" : rightTab !== "note" ? "repertoire-tab-hidden" : ""}`}
            >
              <div className="flex flex-col gap-1.5 border-b border-panel-edge pb-2">
                <Flex align="center" justify="between" gap="2">
                  <Heading as="h2" size="2">
                    招法标记
                    {current && current.uci !== "@fen" && (
                      <Text
                        as="span"
                        size="1"
                        color="gray"
                        weight="regular"
                        className="ml-1.5"
                      >
                        {moveLabel(current)}
                      </Text>
                    )}
                  </Heading>
                  {current &&
                    current.uci !== "@fen" &&
                    current.nags.length > 0 && (
                      <Button
                        size="1"
                        variant="ghost"
                        color="gray"
                        disabled={busy}
                        onClick={() => handleTreeClearNags(current.id)}
                      >
                        清除
                      </Button>
                    )}
                </Flex>
                {current && current.uci !== "@fen" ? (
                  <>
                    <div
                      className="flex flex-wrap gap-1"
                      role="group"
                      aria-label="招法评价标记"
                    >
                      {MOVE_NAGS.map((nag) => {
                        const active = current.nags.includes(nag.code);
                        return (
                          <button
                            key={nag.code}
                            type="button"
                            disabled={busy}
                            aria-pressed={active}
                            aria-label={`${nag.label} ${nag.symbol}`}
                            title={`${nag.symbol} ${nag.label} (${nag.code})`}
                            onClick={() =>
                              handleTreeToggleNag(current.id, nag.code)
                            }
                            className={`min-w-7 rounded-control-sm border px-1.5 py-0.5 text-center text-body-sm font-semibold leading-compact transition-colors focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50 ${
                              active
                                ? "border-accent-edge bg-selected text-accent-ink"
                                : `border-control-edge bg-field hover:bg-nav-hover ${nag.colorClass}`
                            }`}
                          >
                            {nag.symbol}
                          </button>
                        );
                      })}
                    </div>
                    <div
                      className="flex flex-wrap gap-1"
                      role="group"
                      aria-label="局面评估标记"
                    >
                      {POSITION_NAGS.map((nag) => {
                        const active = current.nags.includes(nag.code);
                        return (
                          <button
                            key={nag.code}
                            type="button"
                            disabled={busy}
                            aria-pressed={active}
                            aria-label={`${nag.label} ${nag.symbol}`}
                            title={`${nag.symbol} ${nag.label} (${nag.code})`}
                            onClick={() =>
                              handleTreeToggleNag(current.id, nag.code)
                            }
                            className={`min-w-7 rounded-control-sm border px-1.5 py-0.5 text-center text-body-sm font-medium leading-compact transition-colors focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50 ${
                              active
                                ? "border-accent-edge bg-selected text-accent-ink"
                                : "border-control-edge bg-field text-move hover:bg-nav-hover"
                            }`}
                          >
                            {nag.symbol}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <Text size="1" color="gray">
                    选中招法后可添加 PGN 标记（如 !、?、??）。
                  </Text>
                )}
              </div>
              <Heading as="h2" size="3">
                局面评注
              </Heading>
              <Text size="1" color="gray">
                同一开局库内，相同局面共享评注。
              </Text>
              <TextArea
                aria-label="局面评注"
                disabled={busy}
                value={draft}
                onChange={(e) =>
                  setDrafts((prior) => ({ ...prior, [key]: e.target.value }))
                }
                className="min-h-20 flex-1 resize-none"
                placeholder="记录计划、关键招法与注意事项…"
              />
              <Button
                size="1"
                disabled={busy || !dirty}
                onClick={() => void save(book)}
              >
                保存评注
              </Button>
              <Text size="1" color="gray">
                切换局面或开局库时会先保存评注。
              </Text>
            </Card>
            <Card
              className={
                rightTab === "explorer"
                  ? "flex min-h-0 flex-1 flex-col overflow-hidden p-0"
                  : "hidden"
              }
            >
              <PositionExplorer
                fen={fen}
                defaultColor={book.side}
                filterScopeKey={book.id}
                repertoireUcis={explorerRepertoireUcis}
                active={rightTab === "explorer"}
                disabled={busy}
                onPlayMove={(uci) => {
                  const parsed = parseUciMove(uci);
                  if (parsed) {
                    void play(parsed.from, parsed.to, parsed.promotion);
                  }
                }}
                onOpenGame={(target) => void openExplorerGame(target)}
              />
            </Card>
          </section>
        </div>
      )}
      <Dialog.Root
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setDialog(null);
        }}
      >
        <Dialog.Content maxWidth="620px">
          <Dialog.Title>
            {dialog === "new"
              ? "新建开局库"
              : dialog === "rename"
                ? "编辑开局库"
                : "导入 PGN 到当前开局库"}
          </Dialog.Title>
          <Dialog.Description size="2">
            {dialog === "import"
              ? "合并主线、嵌套变例及评注，重复线路不会重复创建。原有评注会保留。"
              : "填写名称与执棋方。可选择导入 PGN，或创建后直接在棋盘录入。"}
          </Dialog.Description>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitDialog();
            }}
          >
            <fieldset
              disabled={busy}
              className="m-0 grid gap-3 border-0 p-0 pt-4"
            >
              {dialog !== "import" && (
                <>
                  <label>
                    名称
                    <TextField.Root
                      aria-label="开局库名称"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      maxLength={100}
                    />
                  </label>
                  <Select
                    label="开局库执棋方"
                    value={side}
                    options={[
                      { value: "white", label: "执白" },
                      { value: "black", label: "执黑" },
                    ]}
                    onValueChange={setSide}
                  />
                </>
              )}
              {dialog === "new" && (
                <label>
                  初始 FEN（留空使用标准初始局面，导入 PGN 时自动读取）
                  <TextField.Root
                    aria-label="开局库初始 FEN"
                    value={initialFen}
                    onChange={(e) => setInitialFen(e.target.value)}
                  />
                </label>
              )}
              {dialog !== "rename" && (
                <>
                  <TextArea
                    aria-label="开局库 PGN"
                    rows={8}
                    value={pgn}
                    onChange={(e) => setPgn(e.target.value)}
                    placeholder="粘贴 PGN，支持括号中的嵌套变例和评注"
                  />
                  <input
                    ref={fileInput}
                    type="file"
                    accept=".pgn,.txt"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        if (file.size > 10000000) throw Error("文件超过 10 MB");
                        setPgn(await file.text());
                      } catch (error) {
                        setMessage(String(error));
                      } finally {
                        e.target.value = "";
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="soft"
                    onClick={() => fileInput.current?.click()}
                  >
                    选择 PGN 文件
                  </Button>
                </>
              )}
              <p role="status" className="m-0 text-sm text-danger">
                {message}
              </p>
              <Flex justify="end" gap="2">
                <Button
                  type="button"
                  variant="soft"
                  onClick={() => setDialog(null)}
                >
                  取消
                </Button>
                <Button
                  type="submit"
                  disabled={dialog === "import" ? !pgn.trim() : !name.trim()}
                >
                  {busy ? "处理中…" : dialog === "import" ? "合并导入" : "保存"}
                </Button>
              </Flex>
            </fieldset>
          </form>
        </Dialog.Content>
      </Dialog.Root>
      <Dialog.Root
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirmation(null);
        }}
      >
        <Dialog.Content maxWidth="460px">
          <Dialog.Title>
            {confirmation && "book" in confirmation
              ? "删除整个开局库？"
              : "删除此分支？"}
          </Dialog.Title>
          <Dialog.Description>
            {confirmation && "book" in confirmation
              ? "将删除此库的全部线路和评注，其他开局库、对局和题库不受影响。"
              : "将删除此招及其后续分支。其他转置线路和仍被使用的局面评注会保留。此操作不可撤销。"}
          </Dialog.Description>
          <p role="status" className="text-sm text-danger">
            {message}
          </p>
          <Flex justify="end" gap="2" mt="4">
            <Button
              variant="soft"
              disabled={busy}
              onClick={() => setConfirmation(null)}
            >
              取消
            </Button>
            <Button
              color="red"
              disabled={busy}
              onClick={() => void removeConfirmed()}
            >
              确认删除
            </Button>
          </Flex>
        </Dialog.Content>
      </Dialog.Root>
    </div>
  );
}
