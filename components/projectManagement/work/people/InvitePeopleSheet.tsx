import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { AtSign, ChevronRight, Link2, Mail, UserRound, X } from 'lucide-react-native';
import { PROJECT_RIPPLE, ProjectButton, ProjectPill } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import InviteResults from '@/components/projectManagement/work/people/InviteResults';
import ProjectInviteLinkSheet from '@/components/projectManagement/work/people/ProjectInviteLinkSheet';
import RoleSheet from '@/components/projectManagement/work/people/RoleSheet';
import { Skeleton, SkeletonCircle } from '@/components/ui/Skeleton';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useInvitePeople, type InviteResult } from '@/lib/hooks/useInvitePeople';
import { useKnownPeople } from '@/lib/hooks/useKnownPeople';
import { usePickablePeople } from '@/lib/hooks/usePickablePeople';
import { projectInviteTargetRules, type InviteTarget } from '@/lib/services/ProjectInviteTargetRules';
import { PROJECT_ASSIGNABLE_ROLES, PROJECT_ROLE_COPY } from '@/lib/services/ProjectPermissionMatrix';

export type ProjectMemberState = 'member' | 'invited';
export type InvitePeopleSheetProps = {
  visible: boolean;
  projectId: string;
  projectName: string;
  /** Who is already in the project or invited, by user ID. */
  memberStates: { [userId: string]: ProjectMemberState };
  /** Only the owner may invite admins. */
  isOwner: boolean;
  /** Called when at least one invitation went out. */
  onInvited?: (results: InviteResult[]) => void;
  onClose: () => void;
};

/** Mounted only while open, so every opening starts fresh. */
export default function InvitePeopleSheet(props: InvitePeopleSheetProps) {
  return props.visible ? <InvitePeopleContent {...props} /> : null;
}

/** Pick people you know, search Ourlime, or type or paste usernames and emails; one role for all of them. */
function InvitePeopleContent({ projectId, projectName, memberStates, isOwner, onInvited, onClose }: InvitePeopleSheetProps) {
  const { colors } = useAppTheme();
  const invite = useInvitePeople(projectId, onInvited);
  const { activeUserId } = useAppData();
  // Colleagues from other projects first, then friends.
  const known = useKnownPeople([activeUserId ?? '', ...Object.keys(memberStates)]);
  const { people, isLoading, isSearching } = usePickablePeople(known, invite.text);
  const [isChoosingRole, setIsChoosingRole] = useState(false);
  const [isLinkOpen, setIsLinkOpen] = useState(false);
  const roles = useMemo(() => PROJECT_ASSIGNABLE_ROLES.filter((role) => isOwner || role !== 'admin'), [isOwner]);
  // "Invite ana@example.com" while it is still being typed.
  const suggestion = projectInviteTargetRules.read(invite.text, true).targets[0];
  const offersTyped = suggestion !== undefined && (invite.text.includes('@') || (!isSearching && people.length === 0));
  const count = invite.chosen.length + (suggestion && invite.text.includes('@') && !invite.chosen.some((entry) => projectInviteTargetRules.sameTarget(entry.target, suggestion.target)) ? 1 : 0);

  if (invite.results) return <InviteResults results={invite.results} onInviteMore={invite.startAgain} onClose={onClose} />;

  const renderPerson = ({ item }: { item: (typeof people)[number] }) => {
    const state = memberStates[item.userId];
    const person: InviteTarget = { target: item.userId, name: item.name, userId: item.userId, avatar: item.profileImage };
    return (
      <PickerRow
        role="checkbox"
        label={item.name}
        detail={item.userName ? `@${item.userName}` : undefined}
        accessibilityLabel={`${item.name}${state === 'member' ? ', already in this project' : state === 'invited' ? ', already invited' : ''}`}
        leading={<UserAvatar userId={item.userId} profileImage={item.profileImage} firstName={item.name} size={32} />}
        trailing={state ? <ProjectPill label={state === 'member' ? 'In this project' : 'Invited'} tone="neutral" /> : undefined}
        isSelected={invite.chosen.some((entry) => entry.target === item.userId)}
        isDisabled={state !== undefined || invite.isSending}
        onPress={() => invite.toggle(person)}
      />
    );
  };
  const empty = isLoading
    ? <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading people you know">{[1, 2, 3, 4].map((row) => <View key={row} style={styles.skeleton}><SkeletonCircle size={32} /><Skeleton width="44%" height={16} /></View>)}</View>
    : <Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.mutedText }]}>{isSearching ? 'Searching Ourlime…' : invite.text.trim() ? (offersTyped ? '' : 'Nobody matches. Type a full username or email to invite them.') : 'Search for people, or type usernames and emails.'}</Text>;

  return (
    <PickerSheet visible title="Invite people" onClose={onClose} isTall isLocked={invite.isSending}>
      <TextInput
        value={invite.text}
        onChangeText={(text) => invite.change(text)}
        onSubmitEditing={() => { if (offersTyped) invite.change(invite.text, true); }}
        submitBehavior="submit"
        returnKeyType="done"
        autoCapitalize="none"
        autoCorrect={false}
        editable={!invite.isSending}
        placeholder="Name, @username or email"
        placeholderTextColor={colors.mutedText}
        accessibilityLabel="Name, username or email"
        accessibilityHint="Paste several at once if you like"
        style={[styles.input, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]}
      />
      {invite.chosen.length > 0 ? (
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.chosen} contentContainerStyle={styles.chips}>
          {invite.chosen.map((person) => (
            <Pressable key={person.target} accessibilityRole="button" accessibilityLabel={`Remove ${person.name}`} disabled={invite.isSending} onPress={() => invite.toggle(person)} hitSlop={4} android_ripple={PROJECT_RIPPLE} style={[styles.chip, { backgroundColor: colors.control }]}>
              <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.text, fontSize: 14, fontWeight: '600' }}>{person.name}</Text>
              <X size={14} color={colors.icon} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <View style={styles.list}>
        <FlashList
          data={people}
          extraData={[invite.chosen, invite.isSending, memberStates]}
          keyExtractor={(person) => person.userId}
          renderItem={renderPerson}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={offersTyped ? <PickerRow role="button" label={`Invite ${suggestion.name}`} leading={suggestion.name.startsWith('@') ? <AtSign size={20} color={colors.accentText} /> : <Mail size={20} color={colors.accentText} />} onPress={() => invite.change(invite.text, true)} /> : null}
          ListEmptyComponent={empty}
        />
      </View>

      <View style={[styles.footer, { borderTopColor: colors.border }]}>
        <PickerRow role="button" label="Role" leading={<UserRound size={20} color={colors.icon} />} trailing={<Text style={{ color: colors.accentText, fontSize: 15, fontWeight: '700' }}>{PROJECT_ROLE_COPY[invite.role].label}</Text>} accessibilityLabel={`Role: ${PROJECT_ROLE_COPY[invite.role].label}. Change`} isDisabled={invite.isSending} onPress={() => setIsChoosingRole(true)} />
        <PickerRow role="button" label="Invite with a link" leading={<Link2 size={20} color={colors.icon} />} trailing={<ChevronRight size={20} color={colors.icon} />} isDisabled={invite.isSending} onPress={() => setIsLinkOpen(true)} />
        {invite.error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructiveText }]}>{invite.error}</Text> : null}
        <View style={styles.send}><ProjectButton label={count > 1 ? `Invite ${count} people` : 'Invite'} isBusy={invite.isSending} busyLabel="Inviting" isDisabled={count === 0} onPress={() => void invite.send()} /></View>
      </View>

      <RoleSheet visible={isChoosingRole} title="Role" roles={roles} value={invite.role} onSelect={invite.setRole} onClose={() => setIsChoosingRole(false)} />
      <ProjectInviteLinkSheet visible={isLinkOpen} projectId={projectId} projectName={projectName} onClose={() => setIsLinkOpen(false)} />
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 48, marginHorizontal: 16, marginVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
  chosen: { flexGrow: 0, maxHeight: 96 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 4 },
  chip: { minHeight: 36, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 18, overflow: 'hidden' },
  list: { flex: 1 },
  skeleton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  note: { paddingHorizontal: 16, paddingVertical: 12, fontSize: 14, lineHeight: 20 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 4 },
  error: { paddingHorizontal: 16, paddingVertical: 4, fontSize: 14, lineHeight: 20 },
  send: { paddingHorizontal: 16, paddingTop: 8 },
});
