import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { projectPulseService, type ProjectDirectoryPulse } from '@/lib/services/ProjectPulseService';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import type { ProjectRecord } from '@/lib/types/project';

/** Overdue counts and next milestones for the projects-list cards; reloads when the list changes. */
export function useProjectPulses(projects: readonly ProjectRecord[], viewerId: string) {
  const [pulses, setPulses] = useState<{ viewerId: string; values: Map<string, ProjectDirectoryPulse> } | null>(null);
  const generation = useRef(0);
  const projectsRef = useRef(projects);
  // Before the effect below, which reads it.
  useEffect(() => { projectsRef.current = projects; }, [projects]);
  // Only the projects that get a pulse, and their last change, decide when to read again.
  const today = projectInsightRules.today();
  const targets = useMemo(() => projectPulseService.eligible(projects), [projects]);
  const listKey = useMemo(() => JSON.stringify([today, targets.map(({ id, updatedAt }) => [id, updatedAt])]), [targets, today]);

  const load = useCallback(async (force: boolean): Promise<void> => {
    if (!viewerId) return;
    const current = ++generation.current;
    const next = await projectPulseService.load(projectsRef.current, viewerId, force);
    if (current === generation.current) setPulses({ viewerId, values: next });
  }, [viewerId]);

  useEffect(() => {
    if (targets.length > 0 && viewerId) void load(false);
    else setPulses(null);
    return () => { generation.current += 1; };
  }, [listKey, load, targets.length, viewerId]);

  const visiblePulses = useMemo(() => {
    const visible = new Map<string, ProjectDirectoryPulse>();
    if (pulses?.viewerId === viewerId) {
      for (const { id } of targets) {
        const pulse = pulses.values.get(id);
        if (pulse) visible.set(id, pulse);
      }
    }
    return visible;
  }, [pulses, targets, viewerId]);
  return { pulses: visiblePulses, isLoaded: pulses?.viewerId === viewerId, reload: useCallback(() => load(true), [load]) };
}
