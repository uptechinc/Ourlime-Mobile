import { useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { PROJECT_CARD, ProjectButton, ProjectSegmented, PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { formatProjectBudgetAmount, useProjectBudget } from '@/lib/hooks/useProjectBudget';
import { PROJECT_EXPENSE_LIMIT, type ProjectExpenseStatus } from '@/lib/types/projectBudget';

const STATUS_OPTIONS: { value: ProjectExpenseStatus; label: string }[] = [
  { value: 'planned', label: 'Planned' },
  { value: 'recorded', label: 'Recorded' },
];

function ProjectBudgetDetails({ projectId, active }: { projectId: string; active: boolean }) {
  const { colors } = useAppTheme();
  const form = useProjectBudget(projectId);
  const { budget, busy, error, draft } = form;
  const [removeId, setRemoveId] = useState<string | null>(null);
  const titleInput = useRef<TextInput>(null);
  const canEdit = Boolean(budget?.canEdit && active);
  const isEditing = Boolean(budget?.expenses.some((expense) => expense.id === draft.id));
  const remaining = budget?.limitMinor === null || budget?.limitMinor === undefined ? null : budget.limitMinor - budget.recordedMinor;
  const input = { color: colors.text, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.input, paddingHorizontal: 12, paddingVertical: 10 };
  const heading = { color: colors.text, fontWeight: '700' as const };
  const row = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 };

  return <View style={{ gap: 12 }}>
    {error ? <View style={{ gap: 8 }}>
      <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text>
      <ProjectButton label="Reload budget" variant="secondary" isDisabled={busy} onPress={() => void form.reload()} />
    </View> : null}
    {!budget && busy ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText }}>Loading budget…</Text> : null}
    {budget ? <>
      <View style={{ gap: 4 }}>
        <Text style={heading}>Budget limit · {budget.limitMinor === null ? 'No limit' : formatProjectBudgetAmount(budget.limitMinor)}</Text>
        <Text style={{ color: colors.secondaryText }}>Planned · {formatProjectBudgetAmount(budget.plannedMinor)}</Text>
        <Text style={{ color: colors.secondaryText }}>Recorded · {formatProjectBudgetAmount(budget.recordedMinor)}</Text>
        {remaining !== null ? <Text style={{ color: remaining < 0 ? colors.destructiveText : colors.secondaryText }}>
          {remaining < 0 ? 'Over budget' : 'Remaining after recorded expenses'} · {formatProjectBudgetAmount(Math.abs(remaining))}
        </Text> : null}
      </View>
      {canEdit ? <View style={{ gap: 8 }}>
        <Text style={heading}>Budget limit in TTD</Text>
        <TextInput accessibilityLabel="Budget limit in TTD" style={input} keyboardType="decimal-pad" editable={!busy}
          value={form.limit} onChangeText={form.setLimit} maxLength={13} placeholder="No limit" placeholderTextColor={colors.mutedText} />
        <ProjectButton label="Save limit" variant="secondary" isDisabled={busy} onPress={() => void form.saveLimit()} />
      </View> : <Text style={{ color: colors.secondaryText }}>The budget is read-only while this project is inactive.</Text>}
      {canEdit && (isEditing || budget.expenses.length < PROJECT_EXPENSE_LIMIT) ? (
        <View style={{ gap: 8, borderTopWidth: 1, borderColor: colors.border, paddingTop: 12 }}>
          <Text accessibilityRole="header" style={heading}>{isEditing ? 'Edit expense' : 'Add an expense'}</Text>
          <Text style={heading}>Expense name</Text>
          <TextInput ref={titleInput} accessibilityLabel="Expense name" style={input} value={draft.title} maxLength={120} editable={!busy}
            onChangeText={(title) => form.setDraft({ ...draft, title })} />
          <Text style={heading}>Amount in TTD</Text>
          <TextInput accessibilityLabel="Amount in TTD" style={input} value={draft.amount} maxLength={13} keyboardType="decimal-pad" editable={!busy}
            onChangeText={(amount) => form.setDraft({ ...draft, amount })} />
          <ProjectSegmented options={STATUS_OPTIONS} value={draft.status} accessibilityLabel="Expense status"
            onChange={(status) => { if (!busy) form.setDraft({ ...draft, status }); }} />
          <View style={row}>
            <ProjectButton label={isEditing ? 'Save expense' : 'Add expense'} onPress={() => void form.saveExpense()}
              isDisabled={busy || !draft.title.trim() || !draft.amount.trim()} />
            {isEditing ? <ProjectButton label="Cancel edit" variant="secondary" isDisabled={busy} onPress={form.resetExpense} /> : null}
          </View>
        </View>
      ) : null}
      {budget.expenses.map((expense) => <View key={expense.id} style={{ gap: 8, borderTopWidth: 1, borderColor: colors.border, paddingTop: 10 }}>
        <Text style={heading}>{expense.title}</Text>
        <Text style={{ color: colors.secondaryText }}>{expense.status === 'planned' ? 'Planned' : 'Recorded'} · {formatProjectBudgetAmount(expense.amountMinor)}</Text>
        {canEdit ? <View style={row}>
          {removeId === expense.id ? <>
            <ProjectButton label="Remove expense" variant="danger" isDisabled={busy} onPress={() => { setRemoveId(null); void form.removeExpense(expense.id); }} />
            <ProjectButton label="Keep expense" variant="secondary" isDisabled={busy} onPress={() => setRemoveId(null)} />
          </> : <>
            <ProjectButton label="Edit" accessibilityLabel={`Edit ${expense.title}`} variant="secondary" isDisabled={busy}
              onPress={() => { form.editExpense(expense); requestAnimationFrame(() => titleInput.current?.focus()); }} />
            <ProjectButton label="Remove" accessibilityLabel={`Remove ${expense.title}`} variant="secondary" isDisabled={busy} onPress={() => setRemoveId(expense.id)} />
          </>}
        </View> : null}
      </View>)}
      {budget.expenses.length === 0 ? <Text style={{ color: colors.secondaryText }}>No expenses recorded or planned.</Text> : null}
    </> : null}
  </View>;
}

export default function ProjectBudgetPanel({ projectId, active }: { projectId: string; active: boolean }) {
  const { colors } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  return <View style={[PROJECT_CARD, { paddingVertical: 8, borderColor: colors.border, backgroundColor: colors.surface }]}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded((value) => !value)} android_ripple={PROJECT_RIPPLE}
      style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>Budget and expenses</Text>
      {expanded ? <ChevronUp size={18} color={colors.secondaryText} /> : <ChevronDown size={18} color={colors.secondaryText} />}
    </Pressable>
    {expanded ? <ProjectBudgetDetails projectId={projectId} active={active} /> : null}
  </View>;
}
