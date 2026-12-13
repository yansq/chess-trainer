import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { Button, ContextMenu } from "@radix-ui/themes";
import { ArrowRight, CircleSlash, FileText, Minus, Plus } from "lucide-react";
import {
  buildRepertoireChains,
  chainMoveLabel,
  moveLabel,
  pathTo,
  positionKey,
  type Repertoire,
  type RepertoireChain,
  type RepertoireNode,
} from "./model";
import {
  formatNagList,
  MOVE_NAGS,
  POSITION_NAGS,
  type EditableNagCode,
} from "./nags";

const EMPTY_SET: ReadonlySet<string> = new Set();

interface Props {
  book: Repertoire;
  currentId: string | null;
  busy: boolean;
  select: (id: string | null) => void;
  toggle: (node: RepertoireNode) => void;
  promote: (id: string) => void;
  remove: (id: string) => void;
  toggleNag: (nodeId: string, code: EditableNagCode) => void;
  clearNags: (nodeId: string) => void;
}

interface MenuTarget {
  node: RepertoireNode;
  canPromote: boolean;
}

interface ChainBranchProps {
  chain: RepertoireChain;
  notes: Repertoire["notes"];
  inactive: boolean;
  isRoot: boolean;
  busy: boolean;
  activeCurrentId: string | null;
  activePath: ReadonlySet<string>;
  opened: ReadonlySet<string>;
  collapsed: ReadonlySet<string>;
  select: (id: string | null) => void;
  onToggleOpen: (tailId: string, isOpen: boolean) => void;
}

function collectDefaultOpenIds(chains: RepertoireChain[]) {
  const all: string[] = [];
  const roots: string[] = [];
  function walk(list: RepertoireChain[], isRoot: boolean) {
    for (const chain of list) {
      if (chain.children.length > 0) {
        all.push(chain.tail.id);
        if (isRoot) roots.push(chain.tail.id);
        walk(chain.children, false);
      }
    }
  }
  walk(chains, true);
  return all.length <= 200 ? all : roots;
}

const ChainBranch = memo(function ChainBranchView({
  chain,
  notes,
  inactive,
  isRoot,
  busy,
  activeCurrentId,
  activePath,
  opened,
  collapsed,
  select,
  onToggleOpen,
}: ChainBranchProps) {
  const hasChildren = chain.children.length > 0;
  const tailId = chain.tail.id;
  const open =
    hasChildren &&
    !(activeCurrentId !== null && collapsed.has(tailId)) &&
    (opened.has(tailId) || activePath.has(tailId));

  let branchDisabled = inactive;
  const moveItems = chain.nodes.map((node, nodeIndex) => {
    const nodeDisabled = branchDisabled || node.disabled;
    branchDisabled = nodeDisabled;
    const previous = nodeIndex > 0 ? chain.nodes[nodeIndex - 1] : undefined;
    const label = chainMoveLabel(node, previous);
    const formattedNags = formatNagList(node.nags);
    const nagsText = formattedNags.map((nag) => nag.symbol).join("");
    const hasNote = Boolean(notes[positionKey(node.fenAfter)]);
    const isSelected = activeCurrentId === node.id;
    const canPromote = nodeIndex === 0 && chain.siblingIndex !== 0;

    return (
      <button
        key={node.id}
        type="button"
        disabled={busy}
        data-node-id={node.id}
        data-can-promote={canPromote ? "true" : "false"}
        onClick={() => select(node.id)}
        aria-current={isSelected ? "step" : undefined}
        title={`${moveLabel(node)}${nagsText}`}
        className={`inline-flex items-center gap-0.5 rounded-control-sm px-0.5 py-0.5 text-left text-body-sm leading-compact transition-colors hover:bg-nav-hover focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50 ${
          isSelected
            ? "bg-selected font-semibold text-accent-ink"
            : nodeDisabled
              ? "text-muted"
              : "font-normal text-move"
        }`}
      >
        <span>
          {label}
          {formattedNags.map((nag) => (
            <span
              key={nag.code}
              className={
                nodeDisabled
                  ? "text-muted"
                  : `font-semibold ${nag.colorClass}`
              }
            >
              {nag.symbol}
            </span>
          ))}
        </span>
        {nodeDisabled && (
          <CircleSlash size={11} className="shrink-0" aria-label="已禁用" />
        )}
        {hasNote && (
          <FileText size={11} className="shrink-0" aria-label="有局面评注" />
        )}
      </button>
    );
  });

  const branchClass = isRoot
    ? undefined
    : hasChildren
      ? "repertoire-chain-branch repertoire-chain-branch-parent"
      : "repertoire-chain-branch";
  const transposition = chain.transposition;

  return (
    <div className={branchClass}>
      <div
        className={
          open
            ? "repertoire-chain-row repertoire-chain-row-open"
            : "repertoire-chain-row"
        }
      >
        {hasChildren && (
          <button
            type="button"
            className="repertoire-tree-toggle"
            aria-label={`${open ? "折叠" : "展开"} ${moveLabel(chain.tail)}`}
            aria-expanded={open}
            onClick={() => onToggleOpen(tailId, open)}
          >
            {open ? <Minus size={10} /> : <Plus size={10} />}
          </button>
        )}
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-0.5 gap-y-0.5">
          {moveItems}
          {transposition && (
            <button
              type="button"
              disabled={busy}
              onClick={() => select(transposition.nextNodeId)}
              aria-label={`转置跳转到 ${transposition.nextMoveLabel}`}
              title={
                transposition.continuationCount > 1
                  ? `转置到相同局面，跳转到 ${transposition.nextMoveLabel}（共 ${transposition.continuationCount} 条后续）`
                  : `转置到相同局面，跳转到 ${transposition.nextMoveLabel}`
              }
              className={`inline-flex items-center gap-0.5 rounded-control-sm px-1 py-0.5 text-left text-body-sm leading-compact transition-colors hover:bg-nav-hover focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50 ${
                branchDisabled
                  ? "text-muted hover:text-accent-ink"
                  : "text-accent-ink"
              }`}
            >
              <span>({transposition.nextMoveLabel}</span>
              <ArrowRight size={11} aria-hidden="true" />
              <span>)</span>
            </button>
          )}
        </div>
      </div>
      {open && (
        <div>
          {chain.children.map((child) => {
            const childContainsCurrent = activePath.has(child.head.id);
            return (
              <ChainBranch
                key={child.head.id}
                chain={child}
                notes={notes}
                inactive={branchDisabled}
                isRoot={false}
                busy={busy}
                activeCurrentId={childContainsCurrent ? activeCurrentId : null}
                activePath={childContainsCurrent ? activePath : EMPTY_SET}
                opened={opened}
                collapsed={collapsed}
                select={select}
                onToggleOpen={onToggleOpen}
              />
            );
          })}
        </div>
      )}
      {chain.truncated && (
        <p className="py-0.5 text-xs text-muted">
          线路过深，请使用棋盘导航查看。
        </p>
      )}
    </div>
  );
});

export default memo(function RepertoireTree({
  book,
  currentId,
  busy,
  select,
  toggle,
  promote,
  remove,
  toggleNag,
  clearNags,
}: Props) {
  const chains = useMemo(() => buildRepertoireChains(book), [book]);
  const defaultOpenIds = useMemo(() => collectDefaultOpenIds(chains), [chains]);
  const nodesById = useMemo(() => {
    const map = new Map<string, RepertoireNode>();
    for (const node of book.nodes) map.set(node.id, node);
    return map;
  }, [book.nodes]);
  const [opened, setOpened] = useState<Set<string> | null>(() =>
    defaultOpenIds.length ? new Set(defaultOpenIds) : null,
  );
  const [collapsed, setCollapsed] = useState<{
    ownerId: string | null;
    ids: ReadonlySet<string>;
  }>(() => ({ ownerId: currentId, ids: EMPTY_SET }));
  if (collapsed.ids.size > 0 && collapsed.ownerId !== currentId) {
    setCollapsed({ ownerId: currentId, ids: EMPTY_SET });
  }
  const [menuTarget, setMenuTarget] = useState<MenuTarget | null>(null);
  const effectiveOpened = useMemo(
    () => opened ?? new Set(defaultOpenIds),
    [opened, defaultOpenIds],
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const currentIdRef = useRef(currentId);
  const pathIds: ReadonlySet<string> = useMemo(() => {
    if (!currentId) return EMPTY_SET;
    return new Set(pathTo(book, currentId).map((n) => n.id));
  }, [book, currentId]);

  useEffect(() => {
    currentIdRef.current = currentId;
  }, [currentId]);

  useEffect(() => {
    if (!currentId) return;
    containerRef.current
      ?.querySelector('button[aria-current="step"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [currentId]);

  const handleToggleOpen = useCallback(
    (tailId: string, isOpen: boolean) => {
      setCollapsed((prior) => {
        const ownerId = currentIdRef.current;
        const base = prior.ownerId === ownerId ? prior.ids : EMPTY_SET;
        const next = new Set(base);
        if (isOpen) next.add(tailId);
        else next.delete(tailId);
        return { ownerId, ids: next.size > 0 ? next : EMPTY_SET };
      });
      setOpened((prior) => {
        const next = new Set(prior ?? defaultOpenIds);
        if (isOpen) next.delete(tailId);
        else next.add(tailId);
        return next;
      });
    },
    [defaultOpenIds],
  );

  function handleContextMenu(event: MouseEvent<HTMLDivElement>) {
    const moveButton =
      event.target instanceof Element
        ? event.target.closest("button[data-node-id]")
        : null;
    if (!(moveButton instanceof HTMLButtonElement)) {
      event.stopPropagation();
      setMenuTarget((prev) => (prev ? null : prev));
      return;
    }
    const nodeId = moveButton.dataset.nodeId;
    const node = nodeId ? nodesById.get(nodeId) : undefined;
    if (!node) {
      event.stopPropagation();
      setMenuTarget((prev) => (prev ? null : prev));
      return;
    }
    setMenuTarget({
      node,
      canPromote: moveButton.dataset.canPromote === "true",
    });
  }

  const activeMenuNode = menuTarget
    ? nodesById.get(menuTarget.node.id)
    : undefined;

  return (
    <ContextMenu.Root
      open={activeMenuNode !== undefined}
      onOpenChange={(isOpen) => {
        if (!isOpen) setMenuTarget(null);
      }}
    >
      <ContextMenu.Trigger>
        <div
          ref={containerRef}
          className="min-h-0 overflow-auto overscroll-contain"
          aria-label="开局招法树"
        >
          <div className="min-h-full p-2" onContextMenu={handleContextMenu}>
            <Button
              size="1"
              color="gray"
              variant={currentId === null ? "soft" : "ghost"}
              disabled={busy}
              onClick={() => select(null)}
              className="m-0 mb-1"
            >
              初始局面
            </Button>
            {chains.map((chain) => {
              const containsCurrent = pathIds.has(chain.head.id);
              return (
                <ChainBranch
                  key={chain.head.id}
                  chain={chain}
                  notes={book.notes}
                  inactive={false}
                  isRoot
                  busy={busy}
                  activeCurrentId={containsCurrent ? currentId : null}
                  activePath={containsCurrent ? pathIds : EMPTY_SET}
                  opened={effectiveOpened}
                  collapsed={collapsed.ids}
                  select={select}
                  onToggleOpen={handleToggleOpen}
                />
              );
            })}
            {!book.nodes.length && (
              <p className="p-2 text-sm text-muted">
                在棋盘上走棋，或导入 PGN 添加线路。
              </p>
            )}
          </div>
        </div>
      </ContextMenu.Trigger>
      <ContextMenu.Content size="1">
        {activeMenuNode && menuTarget && (
          <>
            <ContextMenu.Sub>
              <ContextMenu.SubTrigger
                disabled={busy || activeMenuNode.uci === "@fen"}
              >
                招法标记
              </ContextMenu.SubTrigger>
              <ContextMenu.SubContent>
                <ContextMenu.Label>招法评价</ContextMenu.Label>
                {MOVE_NAGS.map((nag) => (
                  <ContextMenu.CheckboxItem
                    key={nag.code}
                    disabled={busy}
                    checked={activeMenuNode.nags.includes(nag.code)}
                    onSelect={() => toggleNag(activeMenuNode.id, nag.code)}
                  >
                    <span className={`mr-1.5 font-semibold ${nag.colorClass}`}>
                      {nag.symbol}
                    </span>
                    <span>{nag.label}</span>
                  </ContextMenu.CheckboxItem>
                ))}
                <ContextMenu.Separator />
                <ContextMenu.Label>局面评估</ContextMenu.Label>
                {POSITION_NAGS.map((nag) => (
                  <ContextMenu.CheckboxItem
                    key={nag.code}
                    disabled={busy}
                    checked={activeMenuNode.nags.includes(nag.code)}
                    onSelect={() => toggleNag(activeMenuNode.id, nag.code)}
                  >
                    <span className={`mr-1.5 font-semibold ${nag.colorClass}`}>
                      {nag.symbol}
                    </span>
                    <span>{nag.label}</span>
                  </ContextMenu.CheckboxItem>
                ))}
                <ContextMenu.Separator />
                <ContextMenu.Item
                  disabled={busy || activeMenuNode.nags.length === 0}
                  onSelect={() => clearNags(activeMenuNode.id)}
                >
                  清除标记
                </ContextMenu.Item>
              </ContextMenu.SubContent>
            </ContextMenu.Sub>
            <ContextMenu.Separator />
            <ContextMenu.Item
              disabled={busy || !menuTarget.canPromote}
              onSelect={() => promote(activeMenuNode.id)}
            >
              设为主线
            </ContextMenu.Item>
            <ContextMenu.Item
              disabled={busy}
              onSelect={() => toggle(activeMenuNode)}
            >
              {activeMenuNode.disabled ? "启用分支" : "禁用分支"}
            </ContextMenu.Item>
            <ContextMenu.Separator />
            <ContextMenu.Item
              color="red"
              disabled={busy}
              onSelect={() => remove(activeMenuNode.id)}
            >
              删除分支
            </ContextMenu.Item>
          </>
        )}
      </ContextMenu.Content>
    </ContextMenu.Root>
  );
});
