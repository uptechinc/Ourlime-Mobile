export const PROJECT_EXPENSE_LIMIT = 100;

export type ProjectExpenseStatus = 'planned' | 'recorded';
export type ProjectExpense = { id: string; title: string; amountMinor: number; status: ProjectExpenseStatus };
export type ProjectBudget = {
  revision: number;
  canEdit: boolean;
  currency: 'TTD';
  limitMinor: number | null;
  plannedMinor: number;
  recordedMinor: number;
  expenses: ProjectExpense[];
};
export type ProjectBudgetInput =
  | { action: 'get'; projectId: string }
  | { action: 'set_limit'; projectId: string; expectedRevision: number; amount: string }
  | { action: 'save_expense'; projectId: string; expectedRevision: number; expenseId: string; title: string; amount: string; status: ProjectExpenseStatus }
  | { action: 'remove_expense'; projectId: string; expectedRevision: number; expenseId: string };
