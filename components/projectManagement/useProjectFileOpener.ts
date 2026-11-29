import { useCallback, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { toast } from 'sonner-native';
import { projectService } from '@/lib/services/ProjectService';
import type { ProjectFileTarget } from '@/lib/services/ProjectFileLinkRules';

/** Stable key of one file target, to show which row is opening. */
export function projectFileKey(target: ProjectFileTarget): string {
  return target.kind === 'task' ? `task:${target.taskId}:${target.attachmentId}` : `evidence:${target.deliverableId}:${target.evidenceId}:${target.revision ?? ''}`;
}

/**
 * Opens task attachments and deliverable evidence files through a short-lived signed link the server makes after
 * rechecking access (never a stored download URL). One file opens at a time; `openingKey` marks the row that is
 * waiting, so it can show a spinner and announce itself as busy. Failures show a short toast.
 */
export function useProjectFileOpener(projectId: string): { openingKey: string; openFile: (target: ProjectFileTarget) => Promise<void> } {
  const [openingKey, setOpeningKey] = useState('');
  const busy = useRef(false);
  const openFile = useCallback(async (target: ProjectFileTarget) => {
    if (busy.current) return;
    busy.current = true;
    setOpeningKey(projectFileKey(target));
    try {
      const url = await projectService.projectFileLink(projectId, target);
      await Linking.openURL(url);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'This file could not be opened. Try again.');
    } finally {
      busy.current = false;
      setOpeningKey('');
    }
  }, [projectId]);
  return { openingKey, openFile };
}
