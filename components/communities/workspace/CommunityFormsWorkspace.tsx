import { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { communityFormExportService } from '@/lib/services/CommunityFormExportService';
import { communityWorkspaceService } from '@/lib/services/CommunityWorkspaceService';
import { useWorkspaceResource } from '@/lib/hooks/useCommunityWorkspace';
import DateTimeField from '@/components/ui/DateTimeField';
import {
  COMMUNITY_FORM_FIELD_LABELS,
  COMMUNITY_FORM_FIELD_TYPES,
  type CommunityForm,
  type CommunityFormAnswer,
  type CommunityFormAnswers,
  type CommunityFormDetail,
  type CommunityFormField,
  type CommunityFormFieldType,
  type CommunityFormInput,
  type CommunityFormResponse,
} from '@/lib/types/communityWorkspace';
import { formatWorkspaceDate, useWorkspaceConfirm, WorkspaceBadge, WorkspaceButton, WorkspaceCard, WorkspaceChoice, WorkspaceInput, WorkspaceItem, WorkspaceSheet, WorkspaceStatus, WorkspaceToggle } from './WorkspaceParts';

type Props = { communityId: string; title: string; currentUserId: string; canCreate: boolean; canRespond: boolean; canViewResponses: boolean };
type DraftField = { label: string; type: CommunityFormFieldType; required: boolean; options: string };
type Draft = { title: string; description: string; fields: DraftField[]; opensAt: Date | null; closesAt: Date | null };

const NEW_FIELD: DraftField = { label: '', type: 'short_text', required: false, options: '' };
const hasOptions = (type: CommunityFormFieldType) => type === 'choice' || type === 'multi_choice';

const answerText = (answer: CommunityFormAnswer | undefined): string => {
  if (answer === undefined || answer === '') return '—';
  if (Array.isArray(answer)) return answer.join(', ');
  if (typeof answer === 'boolean') return answer ? 'Yes' : 'No';
  return String(answer);
};

/** Forms and sign-ups: staff build a form, members fill it in once, staff read the responses. */
export default function CommunityFormsWorkspace({ communityId, title, currentUserId, canCreate, canRespond, canViewResponses }: Props) {
  const { colors } = useAppTheme();
  const forms = useWorkspaceResource(() => communityWorkspaceService.call({ action: 'listForms', communityId }), [communityId]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [filling, setFilling] = useState<CommunityFormDetail | null>(null);
  const [answers, setAnswers] = useState<CommunityFormAnswers>({});
  const [responses, setResponses] = useState<{ form: CommunityForm; items: CommunityFormResponse[]; nextCursor: string | null } | null>(null);
  const { confirm, modal } = useWorkspaceConfirm();
  const list = forms.data?.forms ?? [];

  const create = () => draft && forms.run(async () => {
    const form: CommunityFormInput = {
      title: draft.title,
      description: draft.description,
      fields: draft.fields.map((field) => ({ label: field.label, type: field.type, required: field.required, options: hasOptions(field.type) ? field.options.split('\n').map((option) => option.trim()).filter(Boolean) : [] })),
      opensAt: draft.opensAt?.toISOString() ?? null,
      closesAt: draft.closesAt?.toISOString() ?? null,
    };
    await communityWorkspaceService.call({ action: 'createForm', communityId, form });
    setDraft(null);
  });

  const open = (form: CommunityForm) => forms.run(async () => {
    const detail = await communityWorkspaceService.call({ action: 'getForm', communityId, formId: form.id });
    setAnswers(detail.myAnswers ?? {});
    setFilling(detail);
  }, false);

  const submit = () => filling && forms.run(async () => {
    // Numbers are typed as text and sent as numbers; an empty optional answer is left out.
    const prepared: CommunityFormAnswers = {};
    filling.form.fields.forEach((field) => {
      const value = answers[field.id];
      if (value === undefined || value === '') return;
      prepared[field.id] = field.type === 'number' && typeof value === 'string' ? Number(value) : value;
    });
    await communityWorkspaceService.call({ action: 'submitForm', communityId, formId: filling.form.id, answers: prepared });
    setFilling(null);
  });

  const openResponses = (form: CommunityForm, cursor: string | null = null) => forms.run(async () => {
    const page = await communityWorkspaceService.call({ action: 'listResponses', communityId, formId: form.id, cursor });
    setResponses((current) => ({ form, items: cursor && current ? [...current.items, ...page.items] : page.items, nextCursor: page.nextCursor }));
  }, false);

  const exportResponses = (form: CommunityForm) => forms.run(() => communityFormExportService.shareResponses(communityId, form), false);

  /** Like the website: the person who made a form looks after it, also without the right to create new ones. */
  const canManageForm = (form: CommunityForm) => canCreate || (Boolean(currentUserId) && form.createdBy === currentUserId);

  const updateField = (index: number, change: Partial<DraftField>) => draft && setDraft({ ...draft, fields: draft.fields.map((field, position) => position === index ? { ...field, ...change } : field) });
  const draftValid = Boolean(draft?.title.trim() && draft.fields.length && draft.fields.every((field) => field.label.trim() && (!hasOptions(field.type) || field.options.trim())));

  return (
    <WorkspaceCard title={title} description="Sign-ups, surveys and requests."
      action={canCreate ? <WorkspaceButton variant="primary" label="Create a form" onPress={() => setDraft({ title: '', description: '', fields: [{ ...NEW_FIELD }], opensAt: null, closesAt: null })} /> : null}>
      <WorkspaceStatus isLoading={forms.isLoading && !forms.data} error={!draft && !filling && !responses ? forms.error : null} onRetry={() => void forms.reload()} empty={forms.data && !list.length ? 'No forms yet.' : null} />
      {list.map((form) => (
        <WorkspaceItem key={form.id}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <WorkspaceBadge label={form.isOpen ? 'Open' : form.isClosed ? 'Closed' : 'Not open yet'} tone={form.isOpen ? 'green' : 'neutral'} />
            {form.hasResponded ? <WorkspaceBadge label="You responded" tone="green" /> : null}
            {form.closesAt ? <WorkspaceBadge label={`Closes ${formatWorkspaceDate(form.closesAt, true)}`} tone="amber" /> : null}
          </View>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{form.title}</Text>
          {form.description ? <Text style={{ color: colors.secondaryText }}>{form.description}</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {canRespond && form.isOpen ? <WorkspaceButton variant="primary" label={form.hasResponded ? 'Edit my response' : 'Fill in'} disabled={forms.isWorking} onPress={() => void open(form)} /> : null}
            {canViewResponses ? <WorkspaceButton label={`${form.responseCount} ${form.responseCount === 1 ? 'response' : 'responses'}`} disabled={forms.isWorking} onPress={() => void openResponses(form)} /> : null}
            {canManageForm(form) && !form.isClosed ? <WorkspaceButton label="Close" disabled={forms.isWorking} onPress={() => void forms.run(() => communityWorkspaceService.call({ action: 'closeForm', communityId, formId: form.id }))} /> : null}
            {canManageForm(form) ? <WorkspaceButton variant="danger" label="Delete" onPress={() => confirm({
              title: 'Delete this form?', message: `"${form.title}" and all ${form.responseCount} ${form.responseCount === 1 ? 'response' : 'responses'} will be removed.`, confirmText: 'Delete',
              doneTitle: 'Form deleted', doneMessage: 'The form and its responses were removed.',
              onConfirm: () => forms.run(() => communityWorkspaceService.call({ action: 'deleteForm', communityId, formId: form.id })),
            })} /> : null}
          </View>
        </WorkspaceItem>
      ))}

      <WorkspaceSheet visible={Boolean(draft)} title="Create a form" onClose={() => setDraft(null)} primaryLabel="Publish" onPrimary={() => void create()}
        primaryDisabled={!draftValid} isWorking={forms.isWorking} error={draft ? forms.error : null}>
        {draft ? <>
          <WorkspaceInput label="Title" value={draft.title} maxLength={150} onChangeText={(value) => setDraft({ ...draft, title: value })} />
          <WorkspaceInput label="Description (optional)" value={draft.description} maxLength={2000} multiline onChangeText={(value) => setDraft({ ...draft, description: value })} />
          <DateTimeField label="Opens (optional)" mode="datetime" placeholder="Opens now" value={draft.opensAt} onChange={(date) => setDraft({ ...draft, opensAt: date })} onClear={() => setDraft({ ...draft, opensAt: null })} />
          <DateTimeField label="Closes (optional)" mode="datetime" placeholder="No closing date" minimumDate={draft.opensAt ?? new Date()} value={draft.closesAt} onChange={(date) => setDraft({ ...draft, closesAt: date })} onClear={() => setDraft({ ...draft, closesAt: null })} />
          {draft.fields.map((field, index) => (
            <View key={index} style={{ gap: 10, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}>
              <WorkspaceInput label={`Question ${index + 1}`} value={field.label} maxLength={200} onChangeText={(value) => updateField(index, { label: value })} />
              <WorkspaceChoice label="Answer type" value={field.type} onChange={(type) => updateField(index, { type })}
                options={COMMUNITY_FORM_FIELD_TYPES.map((type) => ({ value: type, label: COMMUNITY_FORM_FIELD_LABELS[type] }))} />
              {hasOptions(field.type) ? <WorkspaceInput label="Options (one per line)" value={field.options} multiline onChangeText={(value) => updateField(index, { options: value })} /> : null}
              <WorkspaceToggle label="Required" value={field.required} onValueChange={(required) => updateField(index, { required })} />
              {draft.fields.length > 1 ? <WorkspaceButton variant="danger" label="Remove question" onPress={() => setDraft({ ...draft, fields: draft.fields.filter((_, position) => position !== index) })} /> : null}
            </View>
          ))}
          {draft.fields.length < 30 ? <WorkspaceButton label="Add a question" onPress={() => setDraft({ ...draft, fields: [...draft.fields, { ...NEW_FIELD }] })} /> : null}
        </> : null}
      </WorkspaceSheet>

      <WorkspaceSheet visible={Boolean(filling)} title={filling?.form.title ?? ''} onClose={() => setFilling(null)} primaryLabel="Submit" onPrimary={() => void submit()} isWorking={forms.isWorking} error={filling ? forms.error : null}>
        {filling?.form.description ? <Text style={{ color: colors.secondaryText }}>{filling.form.description}</Text> : null}
        {filling?.form.fields.map((field) => <FieldInput key={field.id} field={field} value={answers[field.id]} onChange={(value) => setAnswers({ ...answers, [field.id]: value })} />)}
      </WorkspaceSheet>

      <WorkspaceSheet visible={Boolean(responses)} title={responses ? `Responses: ${responses.form.title}` : ''} onClose={() => setResponses(null)} error={responses ? forms.error : null}>
        {responses && !responses.items.length ? <Text style={{ color: colors.mutedText }}>No responses yet.</Text> : null}
        {responses?.items.length ? <WorkspaceButton label={forms.isWorking ? 'Please wait…' : 'Export CSV'} accessibilityLabel="Export all responses as a CSV file" disabled={forms.isWorking} onPress={() => void exportResponses(responses.form)} /> : null}
        {responses?.items.map((response) => (
          <View key={response.userId} style={{ gap: 4, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{response.name}</Text>
            <Text style={{ color: colors.mutedText, fontSize: 12 }}>{formatWorkspaceDate(response.submittedAt, true)}</Text>
            {responses.form.fields.map((field) => <Text key={field.id} style={{ color: colors.secondaryText }}><Text style={{ fontWeight: '700' }}>{field.label}: </Text>{answerText(response.answers[field.id])}</Text>)}
          </View>
        ))}
        {responses?.nextCursor ? <WorkspaceButton label="Show more" disabled={forms.isWorking} onPress={() => void openResponses(responses.form, responses.nextCursor)} /> : null}
      </WorkspaceSheet>
      {modal}
    </WorkspaceCard>
  );
}

function FieldInput({ field, value, onChange }: { field: CommunityFormField; value: CommunityFormAnswer | undefined; onChange: (value: CommunityFormAnswer) => void }) {
  const { colors } = useAppTheme();
  const label = `${field.label}${field.required ? ' *' : ''}`;
  if (field.type === 'checkbox') {
    return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Text style={{ flex: 1, color: colors.text, fontWeight: '700' }}>{label}</Text><Switch accessibilityLabel={field.label} value={value === true} onValueChange={onChange} trackColor={{ true: colors.accent, false: colors.border }} /></View>;
  }
  if (field.type === 'choice') {
    return <WorkspaceChoice label={label} value={typeof value === 'string' ? value : ''} options={field.options.map((option) => ({ value: option, label: option }))} onChange={onChange} />;
  }
  if (field.type === 'multi_choice') {
    const selected = Array.isArray(value) ? value : [];
    return (
      <View style={{ gap: 6 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{label}</Text>
        {field.options.map((option) => {
          const checked = selected.includes(option);
          return (
            <Pressable key={option} accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => onChange(checked ? selected.filter((item) => item !== option) : [...selected, option])}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 }}>
              <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1, borderColor: checked ? colors.accent : colors.border, backgroundColor: checked ? colors.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                {checked ? <Check size={14} color={colors.onAccent} /> : null}
              </View>
              <Text style={{ color: colors.secondaryText }}>{option}</Text>
            </Pressable>
          );
        })}
      </View>
    );
  }
  if (field.type === 'date') {
    return <DateTimeField label={label} mode="date" placeholder="Choose a date" value={typeof value === 'string' && value ? new Date(value) : null} onChange={(date) => onChange(date.toISOString().slice(0, 10))} />;
  }
  return <WorkspaceInput label={label} value={value === undefined ? '' : String(value)} multiline={field.type === 'long_text'} keyboardType={field.type === 'number' ? 'numeric' : undefined}
    maxLength={field.type === 'long_text' ? 3000 : 300} onChangeText={onChange} />;
}
