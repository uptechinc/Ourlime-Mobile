import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner-native';
import { projectQuickDateRules } from '@/lib/services/ProjectQuickDateRules';
import { projectWorkErrorMessage, projectWorkService, type ReminderInput } from '@/lib/services/ProjectWorkService';
import type { ProjectReminder } from '@/lib/types/projectWork';

type TaskReminders = {
  reminders: ProjectReminder[];
  isLoading: boolean;
  error: string;
  retry: () => void;
  save: (input: ReminderInput) => Promise<ProjectReminder | null>;
  remove: (reminder: ProjectReminder) => Promise<void>;
};

/** One task's open reminders (this person's, and the ones they set for others). Nothing is read while it is off. */
export function useTaskReminders(projectId: string, taskId: string, isOn: boolean): TaskReminders {
  const [reminders, setReminders] = useState<ProjectReminder[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isOn || !projectId || !taskId) return;
    let active = true;
    setReminders([]); setIsLoading(true); setError('');
    projectWorkService.reminders({ projectId, taskId })
      .then((loaded) => { if (active) { setReminders(loaded.filter((reminder) => reminder.status !== 'done')); setIsLoading(false); } })
      .catch((cause: unknown) => { if (active) { setError(projectWorkErrorMessage(cause, 'Reminders could not be loaded.')); setIsLoading(false); } });
    return () => { active = false; };
  }, [attempt, isOn, projectId, taskId]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  const save = useCallback(async (input: ReminderInput): Promise<ProjectReminder | null> => {
    try {
      const saved = await projectWorkService.saveReminder(input);
      setReminders((current) => [...current.filter((reminder) => reminder.id !== saved.id), saved].sort((first, second) => first.remindAt - second.remindAt));
      toast.success(`Reminder set for ${projectQuickDateRules.timeLabel(saved.remindAt)}.`);
      return saved;
    } catch (cause: unknown) {
      toast.error(projectWorkErrorMessage(cause, 'The reminder was not saved. Try again.'));
      return null;
    }
  }, []);
  const remove = useCallback(async (reminder: ProjectReminder): Promise<void> => {
    setReminders((current) => current.filter((entry) => entry.id !== reminder.id));
    try {
      await projectWorkService.deleteReminder(reminder.id);
    } catch (cause: unknown) {
      setReminders((current) => [...current, reminder].sort((first, second) => first.remindAt - second.remindAt));
      toast.error(projectWorkErrorMessage(cause, 'The reminder was not removed. Try again.'));
    }
  }, []);
  return { reminders, isLoading, error, retry, save, remove };
}
