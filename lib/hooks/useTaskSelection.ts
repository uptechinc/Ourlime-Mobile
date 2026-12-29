import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler } from 'react-native';
import { InteractionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import type { Task } from '@/lib/types/project';

export type TaskSelection = {
  selectedIds: ReadonlySet<string>;
  /** The chosen tasks as they are now. */
  selected: Task[];
  isSelecting: boolean;
  toggle: (task: Task) => void;
  selectAll: (tasks: readonly Task[]) => void;
  clear: () => void;
};

/** Several tasks chosen by a long press. Back ends it; tasks that left the project drop out by themselves. */
export function useTaskSelection(tasks: readonly Task[]): TaskSelection {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const selected = useMemo(() => (ids.size === 0 ? [] : tasks.filter((task) => ids.has(task.id))), [ids, tasks]);
  const isSelecting = selected.length > 0;
  const clear = useCallback((): void => setIds(new Set()), []);

  const toggle = useCallback((task: Task): void => {
    void InteractionFeedbackService.getInstance().play('selection');
    setIds((current) => {
      const next = new Set(current);
      if (!next.delete(task.id)) next.add(task.id);
      return next;
    });
  }, []);
  const selectAll = useCallback((all: readonly Task[]): void => setIds(new Set(all.map((task) => task.id))), []);

  useEffect(() => {
    if (!isSelecting) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { clear(); return true; });
    return () => subscription.remove();
  }, [clear, isSelecting]);

  return { selectedIds: ids, selected, isSelecting, toggle, selectAll, clear };
}
