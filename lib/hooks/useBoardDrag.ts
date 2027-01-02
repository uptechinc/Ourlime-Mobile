import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Animated, type ScrollView, type View } from 'react-native';
import type { FlashListRef } from '@shopify/flash-list';
import { InteractionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import type { TaskGroup } from '@/lib/services/ProjectTaskGroupRules';
import type { Task } from '@/lib/types/project';

/** Where a held card would go: a column, a place among its other cards, and where to draw the line in the column. */
export type BoardTarget = { key: string; index: number; lineY: number };
type Column = { view: View | null; list: FlashListRef<Task> | null };
type Point = { x: number; y: number };
type Held = { task: Task; fromKey: string; start: Point; finger: Point; board: Point; lists: ReadonlyMap<string, { y: number; height: number }> };

const TICK_MS = 32;
const EDGE = 64;
const SCROLL_STEP = 14;
const SIDE_EDGE = 40;
/** How long a card waits at the side of the screen before the next column comes in. */
const SIDE_WAIT_MS = 450;
const SIDE_PAUSE_MS = 700;

type BoardDragInput = {
  boardRef: RefObject<View | null>;
  scrollRef: RefObject<ScrollView | null>;
  groups: readonly TaskGroup[];
  columnWidth: number;
  gap: number;
  gutter: number;
  boardWidth: number;
  canDrop: (task: Task, from: TaskGroup, to: TaskGroup) => boolean;
  onDrop: (task: Task, from: TaskGroup, to: TaskGroup, index: number) => void;
};

const measured = (view: View | null): Promise<{ x: number; y: number; height: number }> => new Promise((resolve) => {
  if (!view) { resolve({ x: 0, y: 0, height: 0 }); return; }
  view.measureInWindow((x, y, _width, height) => resolve({ x, y, height }));
});

/** Carries a card over the board. Near an edge the column scrolls, or the next column comes in. */
export function useBoardDrag(input: BoardDragInput) {
  const latest = useRef(input);
  useEffect(() => { latest.current = input; });
  const columns = useRef(new Map<string, Column>());
  const scrollX = useRef(0);
  const held = useRef<Held | null>(null);
  /** Rises with each start and end, so a slow measurement of an old drag is ignored. */
  const turn = useRef(0);
  const target = useRef<BoardTarget | null>(null);
  const side = useRef({ since: 0, pausedUntil: 0 });
  const ghost = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const [shown, setShown] = useState<{ task: Task; target: BoardTarget | null } | null>(null);

  const locate = useCallback((): void => {
    const card = held.current;
    if (!card) return;
    const { groups, columnWidth, gap, gutter, canDrop } = latest.current;
    const x = card.finger.x - card.board.x + scrollX.current - gutter;
    const to = groups[Math.min(groups.length - 1, Math.max(0, Math.floor((x + gap / 2) / (columnWidth + gap))))];
    const from = groups.find((group) => group.key === card.fromKey);
    const list = to ? columns.current.get(to.key)?.list : null;
    const box = to ? card.lists.get(to.key) : undefined;
    let next: BoardTarget | null = null;
    if (to && from && list && box && (to.key === from.key || canDrop(card.task, from, to))) {
      const shift = list.getFirstItemOffset() - list.getAbsoluteLastScrollOffset();
      const y = card.finger.y - box.y - shift;
      let index = 0;
      let line = 0;
      for (let position = 0; position < to.tasks.length; position += 1) {
        const layout = list.getLayout(position);
        if (!layout) break;
        const isHeld = to.tasks[position].id === card.task.id;
        if (layout.y + layout.height / 2 >= y && !isHeld) break;
        line = layout.y + layout.height;
        if (!isHeld) index += 1;
      }
      next = { key: to.key, index, lineY: Math.max(0, Math.min(box.height - 4, line + shift)) };
    }
    const previous = target.current;
    if (previous?.key === next?.key && previous?.index === next?.index && previous?.lineY === next?.lineY) return;
    if (next && (previous?.key !== next.key || previous.index !== next.index)) void InteractionFeedbackService.getInstance().play('selection');
    target.current = next;
    setShown({ task: card.task, target: next });
  }, []);

  const tick = useCallback((): void => {
    const card = held.current;
    if (!card) return;
    const { groups, columnWidth, gap, boardWidth } = latest.current;
    const list = target.current ? columns.current.get(target.current.key)?.list : null;
    const box = target.current ? card.lists.get(target.current.key) : undefined;
    const y = card.finger.y - (box?.y ?? 0);
    if (list && box && y < EDGE && list.getAbsoluteLastScrollOffset() > 0) list.scrollToOffset({ offset: Math.max(0, list.getAbsoluteLastScrollOffset() - SCROLL_STEP), animated: false });
    else if (list && box && y > box.height - EDGE) {
      const most = list.getChildContainerDimensions().height + list.getFirstItemOffset() - box.height;
      if (list.getAbsoluteLastScrollOffset() < most) list.scrollToOffset({ offset: Math.min(most, list.getAbsoluteLastScrollOffset() + SCROLL_STEP), animated: false });
    }
    const x = card.finger.x - card.board.x;
    const direction = x < SIDE_EDGE ? -1 : x > boardWidth - SIDE_EDGE ? 1 : 0;
    const now = Date.now();
    if (direction === 0) side.current.since = 0;
    else if (side.current.since === 0) side.current.since = now;
    else if (now - side.current.since > SIDE_WAIT_MS && now > side.current.pausedUntil) {
      const step = columnWidth + gap;
      const column = Math.min(groups.length - 1, Math.max(0, Math.round(scrollX.current / step) + direction));
      latest.current.scrollRef.current?.scrollTo({ x: column * step, animated: true });
      side.current.pausedUntil = now + SIDE_PAUSE_MS;
    }
    locate();
  }, [locate]);

  const isHolding = shown !== null;
  useEffect(() => {
    if (!isHolding) return;
    const timer = setInterval(tick, TICK_MS);
    return () => clearInterval(timer);
  }, [isHolding, tick]);

  const handlers = useMemo(() => {
    const moveTo = (card: Held, movedX: number, movedY: number): void => {
      card.finger = { x: card.start.x + movedX, y: card.start.y + movedY };
      ghost.setValue({ x: card.finger.x - card.board.x, y: card.finger.y - card.board.y });
    };
    return {
      /** `grip` is the handle under the finger; `touch` is the place on it. */
      start: async (task: Task, fromKey: string, grip: View | null, touch: Point): Promise<void> => {
        const mine = ++turn.current;
        const [board, handle, lists] = await Promise.all([
          measured(latest.current.boardRef.current), measured(grip),
          // A column without quick add has its list higher up.
          Promise.all([...columns.current].map(async ([key, column]) => [key, await measured(column.view)] as const)),
        ]);
        if (turn.current !== mine) return;
        const start = { x: handle.x + touch.x, y: handle.y + touch.y };
        held.current = { task, fromKey, start, finger: start, board, lists: new Map(lists) };
        side.current = { since: 0, pausedUntil: 0 };
        target.current = null;
        moveTo(held.current, 0, 0);
        setShown({ task, target: null });
      },
      move: (movedX: number, movedY: number): void => { if (held.current) moveTo(held.current, movedX, movedY); },
      end: (isDropped: boolean): void => {
        turn.current += 1;
        const card = held.current;
        locate();
        const place = target.current;
        held.current = null;
        target.current = null;
        setShown(null);
        if (!card || !place || !isDropped) return;
        const { groups, onDrop } = latest.current;
        const from = groups.find((group) => group.key === card.fromKey);
        const to = groups.find((group) => group.key === place.key);
        // The list may have changed meanwhile; a task that left it is not moved.
        const task = from?.tasks.find((entry) => entry.id === card.task.id);
        if (from && to && task) onDrop(task, from, to, place.index);
      },
    };
  }, [ghost, locate]);

  const registerView = useCallback((key: string, view: View | null): void => { columns.current.set(key, { list: columns.current.get(key)?.list ?? null, view }); }, []);
  const registerList = useCallback((key: string, list: FlashListRef<Task> | null): void => { columns.current.set(key, { view: columns.current.get(key)?.view ?? null, list }); }, []);
  const handleScrollX = useCallback((x: number): void => { scrollX.current = x; }, []);
  return { held: shown, ghost, handlers, registerView, registerList, handleScrollX };
}

export type BoardDragHandlers = ReturnType<typeof useBoardDrag>['handlers'];
