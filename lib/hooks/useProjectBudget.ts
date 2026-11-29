import { useCallback, useEffect, useRef, useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import type { ProjectBudget, ProjectBudgetInput, ProjectExpense } from '@/lib/types/projectBudget';
import { withCleanup } from '@/lib/utils/withCleanup';

type ExpenseDraft = { id: string; title: string; amount: string; status: ProjectExpense['status'] };
const EMPTY_EXPENSE: ExpenseDraft = { id: '', title: '', amount: '', status: 'planned' };
const money = new Intl.NumberFormat('en-TT', { style: 'currency', currency: 'TTD', currencyDisplay: 'code' });

export const formatProjectBudgetAmount = (minor: number): string => money.format(minor / 100);

export function useProjectBudget(projectId: string) {
  const [budget, setBudget] = useState<ProjectBudget | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [limit, setLimit] = useState('');
  const [draft, setDraft] = useState<ExpenseDraft>(EMPTY_EXPENSE);
  const generation = useRef(0);
  const pending = useRef(false);
  const readRequest = useRef<{ projectId: string; result: Promise<ProjectBudget> } | null>(null);

  const requestBudget = useCallback(async (input: ProjectBudgetInput): Promise<boolean> => {
    if (pending.current) return false;
    pending.current = true;
    const request = ++generation.current;
    setBusy(true);
    setError('');
    try {
      const requestData = () => httpsCallable<ProjectBudgetInput, ProjectBudget>(getFunctions(app), 'manageProjectBudget')(input).then(({ data }) => data);
      let result: Promise<ProjectBudget>;
      if (input.action !== 'get') result = requestData();
      else if (readRequest.current?.projectId === input.projectId) result = readRequest.current.result;
      else {
        result = withCleanup(requestData(), () => {
          if (readRequest.current?.result === result) readRequest.current = null;
        });
        readRequest.current = { projectId: input.projectId, result };
      }
      const data = await result;
      if (generation.current !== request) return false;
      setBudget(data);
      if (input.action === 'get' || input.action === 'set_limit') {
        setLimit(data.limitMinor === null ? '' : (data.limitMinor / 100).toFixed(2));
      }
      return true;
    } catch (cause: unknown) {
      if (generation.current === request) {
        if (input.action === 'get') setBudget(null);
        setError(cause instanceof Error ? cause.message : 'Could not load the budget.');
      }
      return false;
    } finally {
      if (generation.current === request) {
        pending.current = false;
        setBusy(false);
      }
    }
  }, []);

  const reload = useCallback(() => requestBudget({ action: 'get', projectId }), [projectId, requestBudget]);
  useEffect(() => {
    void reload();
    return () => { generation.current += 1; pending.current = false; };
  }, [reload]);

  const saveLimit = () => budget ? requestBudget({ action: 'set_limit', projectId, expectedRevision: budget.revision, amount: limit }) : null;

  function editExpense(expense: ProjectExpense) {
    setDraft({ id: expense.id, title: expense.title, amount: (expense.amountMinor / 100).toFixed(2), status: expense.status });
  }

  async function saveExpense() {
    if (!budget || pending.current) return;
    const id = draft.id || `expense-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    setDraft({ ...draft, id });
    if (await requestBudget({ action: 'save_expense', projectId, expectedRevision: budget.revision, expenseId: id,
      title: draft.title, amount: draft.amount, status: draft.status })) setDraft(EMPTY_EXPENSE);
  }

  async function removeExpense(id: string) {
    if (!budget || pending.current) return;
    if (await requestBudget({ action: 'remove_expense', projectId, expectedRevision: budget.revision, expenseId: id })
      && draft.id === id) setDraft(EMPTY_EXPENSE);
  }

  return { budget, busy, error, limit, setLimit, draft, setDraft, editExpense, saveExpense, removeExpense, saveLimit, reload, resetExpense: () => setDraft(EMPTY_EXPENSE) };
}
