import { useState } from 'react';
import { ActivityIndicator, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Eye, Pencil, Plus, Trash2, X } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import SwipeDismissSurface from '@/components/ui/SwipeDismissSurface';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import PollSettingsForm from './PollSettingsForm';
import PollDraftsBar from './PollDraftsBar';
import PollTemplateChips from './PollTemplateChips';
import CommunityPollPreview from './CommunityPollPreview';
import { pollDraftService } from '@/lib/services/PollDraftService';
import { PollSettingsService, pollSettingsService } from '@/lib/services/PollSettingsService';
import type { CommunityPollDraft, PollAudience, PollDraft, PollDraftQuestion, PollSettingsDraft, PollTemplate } from '@/lib/types/polls';

type CommunityPollComposerProps = {
  visible: boolean;
  /** The signed-in user, for drafts (users/{uid}/pollDrafts). */
  uid: string | null;
  communityId: string;
  onClose: () => void;
  eventChoices: { id: string; title: string }[];
  onSubmit: (draft: CommunityPollDraft) => Promise<void>;
};

const blankQuestion = (): PollDraftQuestion => ({ text: '', allowMultiple: false, options: ['', ''] });
const filled = (options: string[]) => options.map((option) => option.trim()).filter(Boolean);
/** Directive OL-ENG-01 POL-06: research polls stay off until a protocol is approved (the server refuses them too). */
const RESEARCH_MODE_AVAILABLE = false;

/**
 * The app's Community poll creator (the website's CreatePollModal in Community mode): templates, single question or
 * multi-question consultation, the shared settings (schedule, results release, anonymity, multiple choice), audience
 * and research mode with a consent statement.
 */
export default function CommunityPollComposer({ visible, uid, communityId, onClose, eventChoices, onSubmit }: CommunityPollComposerProps) {
  const { colors } = useAppTheme();
  const [template, setTemplate] = useState('quick_poll');
  const [pollType, setPollType] = useState<'single' | 'consultation'>('single');
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [questions, setQuestions] = useState<PollDraftQuestion[]>([blankQuestion()]);
  const [settings, setSettings] = useState<PollSettingsDraft>(PollSettingsService.DEFAULTS);
  const [audience, setAudience] = useState<PollAudience>('members');
  const [audienceEventId, setAudienceEventId] = useState<string | null>(null);
  const [research, setResearch] = useState(false);
  const [consentText, setConsentText] = useState('');
  const [breakdownIndex, setBreakdownIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [isPreview, setIsPreview] = useState(false);

  const input = { padding: 13, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text };
  const label = { color: colors.secondaryText, fontWeight: '800' as const, marginTop: 17, marginBottom: 7 };

  const applyTemplate = (item: PollTemplate) => {
    setTemplate(item.id);
    setPollType(item.pollType);
    setQuestion(item.question);
    setOptions(item.options.length ? item.options : ['', '']);
    setQuestions(item.questions.length ? item.questions.map((entry) => ({ ...entry, options: [...entry.options] })) : [blankQuestion()]);
    setSettings({ ...PollSettingsService.DEFAULTS, ...item.settings });
    if (item.pollType === 'single') setResearch(false);
  };

  const reset = () => {
    applyTemplate(PollSettingsService.TEMPLATES[0]);
    setAudience('members'); setAudienceEventId(null); setResearch(false); setConsentText(''); setBreakdownIndex(null); setProblem(null); setDraftId(null); setIsPreview(false);
  };

  const buildDraft = (): Omit<PollDraft, 'id' | 'updatedAt'> => ({
    kind: 'community', communityId, question, options, settings, pollType, questions,
    research: { enabled: research, consentText, breakdownQuestionIndex: breakdownIndex },
    audience, audienceEventId: audienceEventId ?? '', template,
  });

  const resumeDraft = (draft: PollDraft) => {
    setTemplate(draft.template || 'quick_poll');
    setPollType(draft.pollType);
    setQuestion(draft.question);
    setOptions(draft.options.length >= 2 ? draft.options : [...draft.options, '', ''].slice(0, 2));
    setQuestions(draft.questions.length ? draft.questions : [blankQuestion()]);
    setSettings(draft.settings);
    setAudience(draft.audience);
    setAudienceEventId(draft.audienceEventId || null);
    setResearch(RESEARCH_MODE_AVAILABLE && draft.research.enabled);
    setConsentText(draft.research.consentText);
    setBreakdownIndex(draft.research.breakdownQuestionIndex);
    setProblem(null);
  };

  const validate = (): string | null => {
    if (!question.trim()) return pollType === 'consultation' ? 'Give the consultation a title.' : 'Enter a poll question.';
    if (pollType === 'single') {
      const optionsProblem = pollSettingsService.validateOptions(options);
      if (optionsProblem) return optionsProblem;
    } else {
      for (const [index, entry] of questions.entries()) {
        if (!entry.text.trim()) return `Question ${index + 1} needs text.`;
        if (filled(entry.options).length < 2) return `Question ${index + 1} needs at least two options.`;
      }
      if (research && consentText.trim().length < 20) return 'Explain how responses will be used (at least 20 characters).';
    }
    if (audience === 'event' && !audienceEventId) return 'Choose the event whose registered people can vote.';
    return pollSettingsService.validate(settings);
  };

  const openPreview = () => {
    const issue = validate();
    setProblem(issue);
    if (!issue) setIsPreview(true);
  };
  const audienceText = audience === 'staff' ? 'This Community\'s admins and moderators'
    : audience === 'event' ? `People registered for ${eventChoices.find((event) => event.id === audienceEventId)?.title ?? 'the chosen event'}`
      : 'All members of this Community';

  const submit = async () => {
    const issue = validate();
    if (issue) { setProblem(issue); return; }
    setBusy(true);
    setProblem(null);
    try {
      await onSubmit({
        question, pollType, options: filled(options),
        questions: questions.map((entry) => ({ text: entry.text, allowMultiple: entry.allowMultiple, options: filled(entry.options) })),
        settings: { ...settings, allowMultiple: pollType === 'single' && settings.allowMultiple },
        audience, audienceEventId: audience === 'event' ? audienceEventId : null,
        research: { enabled: pollType === 'consultation' && research, consentText: consentText.trim(), breakdownQuestionId: research && breakdownIndex !== null ? `q${breakdownIndex + 1}` : null },
        template,
      });
      if (draftId && uid) await pollDraftService.remove(uid, draftId).catch(() => undefined);
      reset();
      onClose();
    } catch (error: unknown) {
      setProblem(error instanceof Error ? error.message : 'The poll could not be created.');
    } finally {
      setBusy(false);
    }
  };

  const chip = (key: string, text: string, selected: boolean, onPress: () => void, disabled = false) => (
    <TouchableOpacity key={key} onPress={onPress} disabled={disabled} accessibilityRole="radio" accessibilityState={{ selected, disabled }}
      style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, opacity: disabled ? 0.5 : 1, borderColor: selected ? colors.accent : colors.border, backgroundColor: selected ? colors.successSurface : colors.surface }}>
      <Text style={{ color: selected ? colors.accentText : colors.secondaryText, fontWeight: '800', fontSize: 12 }}>{text}</Text>
    </TouchableOpacity>
  );

  const optionEditor = (values: string[], onChange: (next: string[]) => void, prefix: string) => (
    <View>
      {values.map((value, index) => (
        <View key={`${prefix}-${index}`} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
          <TextInput value={value} onChangeText={(text) => onChange(values.map((item, itemIndex) => (itemIndex === index ? text : item)))} maxLength={100}
            placeholder={`Option ${index + 1}`} placeholderTextColor={colors.mutedText} accessibilityLabel={`${prefix} option ${index + 1}`} style={[input, { flex: 1 }]} />
          {values.length > 2 ? (
            <TouchableOpacity onPress={() => onChange(values.filter((_, itemIndex) => itemIndex !== index))} accessibilityLabel={`Remove option ${index + 1}`} style={{ padding: 8 }}>
              <Trash2 size={16} color={colors.destructive} />
            </TouchableOpacity>
          ) : null}
        </View>
      ))}
      {values.length < 10 ? (
        <TouchableOpacity onPress={() => onChange([...values, ''])} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
          <Plus size={16} color={colors.accent} />
          <Text style={{ marginLeft: 5, color: colors.accentText, fontWeight: '800' }}>Add option</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );

  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="none" presentationStyle="overFullScreen" onRequestClose={onClose}>
      <SwipeDismissSurface visible={visible} onDismiss={onClose} handleColor={colors.border} disabled={busy} accessibilityLabel="Swipe down to close poll creation" style={{ flex: 1, backgroundColor: colors.canvas }}>
        <SafeAreaView /* discipline-exempt safe-area-edges: the swipe surface applies the top inset */ edges={['left', 'right']} style={{ flex: 1, backgroundColor: colors.canvas }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }}>
            <Text style={{ flex: 1, color: colors.text, fontSize: 20, fontWeight: '900' }}>{isPreview ? 'Preview' : 'Create poll'}</Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Close"><X size={23} color={colors.icon} /></TouchableOpacity>
          </View>
          <KeyboardSafeView style={{ flex: 1 }}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18, paddingBottom: 45 }}>
              {isPreview ? (
                <CommunityPollPreview question={question} pollType={pollType} options={filled(options)} questions={questions.map((entry) => ({ ...entry, options: filled(entry.options) }))} settings={settings} audienceText={audienceText} />
              ) : <>
              <PollDraftsBar uid={uid} kind="community" communityId={communityId} draftId={draftId} onDraftIdChange={setDraftId} buildDraft={buildDraft} onResume={resumeDraft} />
              <Text style={label}>Start from</Text>
              <PollTemplateChips kind="community" selectedId={template} onSelect={applyTemplate} />
              <Text style={label}>Type</Text>
              <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="radiogroup">
                {chip('single', 'Single question', pollType === 'single', () => { setPollType('single'); setResearch(false); })}
                {chip('consultation', 'Consultation', pollType === 'consultation', () => setPollType('consultation'))}
              </View>
              <Text style={label}>{pollType === 'consultation' ? 'Title' : 'Question'}</Text>
              <TextInput value={question} onChangeText={setQuestion} maxLength={500} placeholder={pollType === 'consultation' ? 'What is this consultation about?' : 'What would you like to ask?'}
                placeholderTextColor={colors.mutedText} style={input} />
              {pollType === 'single' ? (
                <>
                  <Text style={label}>Answer options</Text>
                  {optionEditor(options, setOptions, 'Poll')}
                </>
              ) : (
                <>
                  {questions.map((entry, index) => (
                    <View key={`question-${index}`} style={{ marginTop: 16, padding: 13, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                        <Text style={{ flex: 1, color: colors.text, fontWeight: '900' }}>Question {index + 1}</Text>
                        {questions.length > 1 ? (
                          <TouchableOpacity onPress={() => { setQuestions((current) => current.filter((_, itemIndex) => itemIndex !== index)); setBreakdownIndex(null); }} accessibilityLabel={`Remove question ${index + 1}`}>
                            <Trash2 size={16} color={colors.destructive} />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                      <TextInput value={entry.text} maxLength={300} placeholder="Question text" placeholderTextColor={colors.mutedText} style={[input, { marginBottom: 8 }]}
                        onChangeText={(text) => setQuestions((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, text } : item)))} />
                      {optionEditor(entry.options, (next) => setQuestions((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, options: next } : item))), `Question ${index + 1}`)}
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                        <Text style={{ flex: 1, color: colors.secondaryText, fontSize: 13 }}>Allow more than one answer</Text>
                        <Switch value={entry.allowMultiple} accessibilityLabel={`Question ${index + 1} allows more than one answer`}
                          onValueChange={(allowMultiple) => setQuestions((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, allowMultiple } : item)))} />
                      </View>
                    </View>
                  ))}
                  {questions.length < 10 ? (
                    <TouchableOpacity onPress={() => setQuestions((current) => [...current, blankQuestion()])} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', paddingVertical: 10 }}>
                      <Plus size={16} color={colors.accent} />
                      <Text style={{ marginLeft: 5, color: colors.accentText, fontWeight: '800' }}>Add question</Text>
                    </TouchableOpacity>
                  ) : null}
                </>
              )}
              <Text style={label}>Settings</Text>
              <PollSettingsForm value={settings} onChange={setSettings} showMultipleChoice={pollType === 'single'} />
              <Text style={label}>Who can vote</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
                {chip('members', 'All members', audience === 'members', () => setAudience('members'))}
                {chip('staff', 'Admins & moderators', audience === 'staff', () => setAudience('staff'))}
                {chip('event', eventChoices.length ? 'Event attendees' : 'Event attendees (no events)', audience === 'event', () => setAudience('event'), eventChoices.length === 0)}
              </View>
              {audience === 'event' ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  {eventChoices.map((event) => chip(event.id, event.title, audienceEventId === event.id, () => setAudienceEventId(event.id)))}
                </View>
              ) : null}
              {RESEARCH_MODE_AVAILABLE && pollType === 'consultation' ? (
                <View style={{ marginTop: 17, gap: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', padding: 13, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
                    <View style={{ flex: 1, marginRight: 9 }}>
                      <Text style={{ color: colors.text, fontWeight: '800' }}>Research mode</Text>
                      <Text style={{ color: colors.mutedText, fontSize: 11, marginTop: 2 }}>Participants agree to your consent statement. You get group breakdowns (groups under 20 hidden) and a CSV export.</Text>
                    </View>
                    <Switch value={research} onValueChange={setResearch} accessibilityLabel="Research mode" />
                  </View>
                  {research ? (
                    <>
                      <TextInput value={consentText} onChangeText={setConsentText} maxLength={2000} multiline placeholder="Why you are asking, how answers are used and how long they are kept"
                        placeholderTextColor={colors.mutedText} style={[input, { minHeight: 90, textAlignVertical: 'top' }]} accessibilityLabel="Consent statement" />
                      <Text style={{ color: colors.secondaryText, fontWeight: '800' }}>Break results down by</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {chip('none', 'No breakdown', breakdownIndex === null, () => setBreakdownIndex(null))}
                        {questions.map((entry, index) => (entry.allowMultiple ? null : chip(`b${index}`, entry.text || `Question ${index + 1}`, breakdownIndex === index, () => setBreakdownIndex(index))))}
                      </View>
                    </>
                  ) : null}
                </View>
              ) : null}
              </>}
              <View style={{ marginTop: 18, padding: 12, borderRadius: 14, backgroundColor: colors.successSurface }}>
                <Text style={{ color: colors.successText, fontSize: 12 }}>
                  {settings.anonymous ? 'Anonymous: you will see totals only, never who voted.' : 'You will be able to see who chose each answer. Others see totals only.'}
                  {' '}Results come from people who chose to answer and are not a representative sample.
                </Text>
              </View>
              {problem ? <Text style={{ marginTop: 12, color: colors.destructiveText, fontWeight: '700' }}>{problem}</Text> : null}
              <TouchableOpacity disabled={busy} onPress={() => { if (isPreview) setIsPreview(false); else openPreview(); }} accessibilityRole="button"
                style={{ marginTop: 18, minHeight: 49, flexDirection: 'row', gap: 7, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
                {isPreview ? <Pencil size={17} color={colors.icon} /> : <Eye size={17} color={colors.icon} />}
                <Text style={{ color: colors.text, fontWeight: '900' }}>{isPreview ? 'Back to edit' : 'Preview'}</Text>
              </TouchableOpacity>
              <TouchableOpacity disabled={busy} onPress={() => void submit()} accessibilityRole="button"
                style={{ marginTop: 10, minHeight: 49, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent }}>
                {busy ? <ActivityIndicator color={colors.onAccent} /> : <Text style={{ color: colors.onAccent, fontWeight: '900' }}>{settings.opensAt ? 'Schedule poll' : 'Publish poll'}</Text>}
              </TouchableOpacity>
            </ScrollView>
          </KeyboardSafeView>
        </SafeAreaView>
      </SwipeDismissSurface>
    </Modal>
  );
}
