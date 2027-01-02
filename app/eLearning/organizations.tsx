import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Building2 } from 'lucide-react-native';
import { ELearningButton, ELearningEmptyState, ELearningHeader, ELEARNING_GUTTER, StatusPill } from '@/components/eLearning/ELearningParts';
import CustomModal from '@/components/ui/CustomModal';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { auth } from '@/lib/firebaseConfig';
import { useLearningFeatures } from '@/lib/services/LearningFeatureService';
import { learningCollaborationService } from '@/lib/services/LearningCollaborationService';
import { instructorService } from '@/lib/services/InstructorService';
import { serverMessage } from '@/lib/services/TeachingWorkflowService';
import { formatCertificateDate, readCourseReference } from '@/lib/services/LearningDepthRules';
import type { LearningOrganizationDetail, LearningOrganizationList, LearningOrganizationMember, OrganizationCertificate } from '@/lib/types/learningCollaboration';

const RIPPLE = { color: 'rgba(15,23,42,0.12)' };
type OwnCourse = { id: string; title: string };

/**
 * Learning organizations in the app (Round 3, flag `organizations`, off by default): answer invitations and requests
 * to offer your course, and for an organization you belong to see its courses, add or detach your own, and (org
 * admins) invite and remove instructors and see the certificates of its courses (public facts only, at most 100).
 * Ourlime administrators create and verify organizations in Admin; their "Members and courses" opens one with `?id=`.
 */
export default function OrganizationsScreen() {
  const router = useRouter();
  const { id: requestedId } = useLocalSearchParams<{ id?: string }>();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const features = useLearningFeatures();
  const userId = auth.currentUser?.uid ?? '';
  const [list, setList] = useState<LearningOrganizationList | null>(null);
  const [detail, setDetail] = useState<LearningOrganizationDetail | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(requestedId || null);
  const [ownCourses, setOwnCourses] = useState<OwnCourse[]>([]);
  const [certificates, setCertificates] = useState<OrganizationCertificate[] | null>(null);
  const [certificateCourse, setCertificateCourse] = useState('');
  const [requestCourse, setRequestCourse] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [areCertificatesTruncated, setAreCertificatesTruncated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<LearningOrganizationMember | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const loaded = await learningCollaborationService.listOrganizations();
      setList(loaded);
      const usable = loaded.organizations.filter((entry) => entry.myStatus === 'accepted' || loaded.platformAdmin);
      const next = selectedId && usable.some((entry) => entry.id === selectedId) ? selectedId : usable[0]?.id ?? null;
      setSelectedId(next);
      setDetail(next ? await learningCollaborationService.getOrganization(next) : null);
    } catch (loadError: unknown) {
      console.error('[OrganizationsScreen.load] Error:', loadError instanceof Error ? loadError.message : 'Unknown error');
      setError(serverMessage(loadError, 'Organizations could not load. Pull to try again.'));
    }
  }, [selectedId]);

  useEffect(() => { if (features.organizations) void load(); }, [features.organizations, load]);
  useEffect(() => {
    if (!userId || !features.organizations) return;
    let active = true;
    instructorService.getMyCourses(userId)
      .then((courses) => { if (active) setOwnCourses(courses.map((course) => ({ id: course.id, title: course.title }))); })
      .catch((loadError: unknown) => console.error('[OrganizationsScreen.ownCourses] Error:', loadError instanceof Error ? loadError.message : 'Unknown error'));
    return () => { active = false; };
  }, [userId, features.organizations]);

  const act = async (task: () => Promise<string>) => {
    setBusy(true);
    try {
      setNotice(await task());
      await load();
    } catch (actError: unknown) {
      console.error('[OrganizationsScreen.act] Error:', actError instanceof Error ? actError.message : 'Unknown error');
      setNotice(serverMessage(actError, 'That did not work. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const loadCertificates = async (organizationId: string, courseId: string) => {
    setBusy(true);
    try {
      const loaded = await learningCollaborationService.organizationCertificates(organizationId, courseId);
      setCertificates(loaded.certificates);
      setAreCertificatesTruncated(loaded.truncated);
      setCertificateCourse(courseId);
    } catch (loadError: unknown) {
      console.error('[OrganizationsScreen.certificates] Error:', loadError instanceof Error ? loadError.message : 'Unknown error');
      setNotice(serverMessage(loadError, 'Certificates could not load.'));
    } finally {
      setBusy(false);
    }
  };

  const invitations = list?.organizations.filter((entry) => entry.myStatus === 'invited') ?? [];
  const usable = list?.organizations.filter((entry) => entry.myStatus === 'accepted' || list.platformAdmin) ?? [];
  const attachedIds = new Set(detail?.courses.map((course) => course.courseId) ?? []);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ELearningHeader title="Organizations" subtitle="E-Learning" onBack={() => router.back()} />
      {!features.organizations ? (
        <ELearningEmptyState icon={<Building2 size={28} color={colors.mutedText} />} title="Organizations are not available yet" hint="Ourlime will open course organizations once they are approved. Your courses and certificates are unchanged." />
      ) : list === null && !error ? (
        <View style={styles.center}><ActivityIndicator color={colors.accent} accessibilityLabel="Loading organizations" /></View>
      ) : (
        <KeyboardSafeView style={styles.flex}>
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.column}>
          {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
          {invitations.map((organization) => (
            <View key={organization.id} style={styles.card}>
              <Text style={styles.title}>{organization.name} invited you</Text>
              <Text style={styles.muted}>As {organization.myRole === 'org_admin' ? 'an org admin' : 'an instructor'}.</Text>
              <View style={styles.row}>
                <ELearningButton label="Accept" isBusy={busy} onPress={() => void act(async () => { await learningCollaborationService.respondInvitation(organization.id, true); return 'You joined the organization.'; })} style={styles.flex} />
                <ELearningButton label="Decline" variant="secondary" isDisabled={busy} onPress={() => void act(async () => { await learningCollaborationService.respondInvitation(organization.id, false); return 'Invitation declined.'; })} style={styles.flex} />
              </View>
            </View>
          ))}
          {(list?.courseRequests ?? []).map((request) => (
            <View key={request.id} style={styles.card}>
              <Text style={styles.title}>{request.organizationName} asks to offer {request.courseTitle}</Text>
              <Text style={styles.muted}>Nothing changes unless you accept, and you can detach it later.</Text>
              <View style={styles.row}>
                <ELearningButton label="Accept" isBusy={busy} onPress={() => void act(async () => { await learningCollaborationService.respondCourseRequest(request.organizationId, request.courseId, true); return 'The course is now offered under the organization.'; })} style={styles.flex} />
                <ELearningButton label="Decline" variant="secondary" isDisabled={busy} onPress={() => void act(async () => { await learningCollaborationService.respondCourseRequest(request.organizationId, request.courseId, false); return 'Request declined.'; })} style={styles.flex} />
              </View>
            </View>
          ))}
          {usable.length === 0 ? <Text style={styles.empty}>You are not a member of any organization. An Ourlime administrator or an organization&apos;s admin can invite you.</Text> : null}
          {usable.length > 1 ? (
            <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Organization">
              {usable.map((organization) => (
                <Pressable key={organization.id} accessibilityRole="radio" accessibilityState={{ selected: organization.id === selectedId, disabled: busy }} disabled={busy} android_ripple={RIPPLE} onPress={() => { setSelectedId(organization.id); setCertificates(null); setCertificateCourse(''); setRequestCourse(''); }} style={[styles.chip, organization.id === selectedId ? styles.chipSelected : null]}>
                  <Text style={styles.chipText}>{organization.name}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {detail ? (
            <>
              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.heading}>{detail.organization.name}</Text>
                <View style={styles.row}>
                  <StatusPill label={detail.organization.verified ? 'Verified' : 'Not verified'} tone={detail.organization.verified ? 'success' : 'neutral'} />
                  {detail.organization.status === 'suspended' ? <StatusPill label="Suspended" tone="danger" /> : null}
                </View>
                <Text style={styles.muted}>{detail.organization.verified ? 'Certificate checks of its courses say "Offered by" it, and that it is not an accredited qualification.' : 'Until Ourlime verifies it, public certificate checks do not name it.'}</Text>
              </View>

              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.title}>Courses ({detail.courses.length})</Text>
                {detail.courses.length === 0 ? <Text style={styles.muted}>No courses yet.</Text> : null}
                {detail.courses.map((course) => (
                  <View key={course.courseId} style={styles.line}>
                    <Text style={[styles.body, styles.flex]} numberOfLines={2}>{course.title} · {course.ownerName}</Text>
                    {detail.canManage || ownCourses.some((own) => own.id === course.courseId) ? (
                      <ELearningButton label="Detach" variant="secondary" isDisabled={busy} onPress={() => void act(async () => { await learningCollaborationService.detachCourse(course.courseId); return 'Course detached. Certificates already issued keep the organization.'; })} />
                    ) : null}
                  </View>
                ))}
                {detail.organization.myStatus === 'accepted' ? ownCourses.filter((course) => !attachedIds.has(course.id)).map((course) => (
                  <View key={course.id} style={styles.line}>
                    <Text style={[styles.body, styles.flex]} numberOfLines={2}>{course.title}</Text>
                    <ELearningButton label="Add" variant="secondary" isDisabled={busy} accessibilityLabel={`Offer ${course.title} under this organization`} onPress={() => void act(async () => { await learningCollaborationService.attachCourse(detail.organization.id, course.id); return 'Course added.'; })} />
                  </View>
                )) : null}
                {detail.canManage ? (
                  <>
                    <Text style={styles.label}>Ask another instructor to offer their course here</Text>
                    <TextInput value={requestCourse} onChangeText={setRequestCourse} autoCapitalize="none" autoCorrect={false} placeholder="Course link or ID" placeholderTextColor={colors.mutedText} accessibilityLabel="Course link or ID" style={styles.input} />
                    <Text style={styles.muted}>The course owner decides. Nothing changes until they accept.</Text>
                    <ELearningButton label="Send request" variant="secondary" isBusy={busy} isDisabled={!readCourseReference(requestCourse)} onPress={() => void act(async () => { const result = await learningCollaborationService.attachCourse(detail.organization.id, readCourseReference(requestCourse)); setRequestCourse(''); return result.attached ? 'Course added.' : 'Request sent to the course owner.'; })} />
                  </>
                ) : null}
              </View>

              {detail.canManage ? (
                <View style={styles.card}>
                  <Text accessibilityRole="header" style={styles.title}>Members ({detail.members.length})</Text>
                  {detail.members.map((member) => (
                    <View key={member.userId} style={styles.line}>
                      <Text style={[styles.body, styles.flex]}>{member.name} · {member.role === 'org_admin' ? 'Org admin' : 'Instructor'}{member.status === 'invited' ? ' · invited' : ''}</Text>
                      {(detail.platformAdmin || member.role === 'org_instructor') && member.userId !== userId ? (
                        <ELearningButton label="Remove" variant="danger" isDisabled={busy} onPress={() => setRemoving(member)} />
                      ) : null}
                    </View>
                  ))}
                  <Text style={styles.label}>Invite an instructor by username (adults only)</Text>
                  <TextInput value={inviteName} onChangeText={setInviteName} autoCapitalize="none" autoCorrect={false} placeholder="@username" placeholderTextColor={colors.mutedText} accessibilityLabel="Instructor's username" style={styles.input} />
                  <ELearningButton label="Invite" isBusy={busy} isDisabled={!inviteName.trim()} onPress={() => void act(async () => { await learningCollaborationService.inviteMember(detail.organization.id, inviteName.trim(), 'org_instructor'); setInviteName(''); return 'Invitation sent. They join once they accept.'; })} />
                </View>
              ) : null}

              {detail.canManage ? (
                <View style={styles.card}>
                  <Text accessibilityRole="header" style={styles.title}>Certificates of these courses</Text>
                  <Text style={styles.muted}>Public facts only, with each learner&apos;s name as they chose to show it. At most 100.</Text>
                  {certificates === null ? <ELearningButton label="Show certificates" variant="secondary" isBusy={busy} onPress={() => void loadCertificates(detail.organization.id, '')} /> : null}
                  {certificates !== null && detail.courses.length > 1 ? (
                    <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Course">
                      {[{ courseId: '', title: 'All courses' }, ...detail.courses].map((course) => (
                        <Pressable key={course.courseId || 'all'} accessibilityRole="radio" accessibilityState={{ selected: certificateCourse === course.courseId, disabled: busy }} disabled={busy} android_ripple={RIPPLE} onPress={() => void loadCertificates(detail.organization.id, course.courseId)} style={[styles.chip, certificateCourse === course.courseId ? styles.chipSelected : null]}>
                          <Text style={styles.chipText} numberOfLines={1}>{course.title}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                  {certificates?.length === 0 ? <Text style={styles.muted}>No certificates yet.</Text> : null}
                  {(certificates ?? []).map((certificate) => (
                    <Pressable key={certificate.certificateId} accessibilityRole="link" android_ripple={RIPPLE} onPress={() => router.push(`/eLearning/certificates/${encodeURIComponent(certificate.code)}`)} style={styles.line}>
                      <Text style={[styles.body, styles.flex]}>{certificate.learnerName || 'Name hidden'} · {certificate.courseTitle} · {formatCertificateDate(certificate.issuedAt)}{certificate.status === 'revoked' ? ' · revoked' : ''}</Text>
                    </Pressable>
                  ))}
                  {areCertificatesTruncated && certificates?.length ? <Text style={styles.muted}>Showing the first 100. Choose a course to narrow the list.</Text> : null}
                </View>
              ) : null}
            </>
          ) : null}
          <CopyrightFooter />
        </ScrollView>
        </KeyboardSafeView>
      )}
      <CustomModal
        visible={removing !== null}
        type="warning"
        title={`Remove ${removing?.name ?? 'this member'}?`}
        message="They lose access to this organization's members and certificates. Courses they added stay with the organization."
        confirmText="Remove"
        cancelText="Cancel"
        isLoading={busy}
        onConfirm={() => {
          const target = removing;
          if (!target || !detail) return;
          void act(async () => { await learningCollaborationService.removeMember(detail.organization.id, target.userId); setRemoving(null); return 'Member removed.'; });
        }}
        onCancel={() => setRemoving(null)}
        onClose={() => setRemoving(null)}
      />
      <CustomModal visible={notice !== null && removing === null} type="info" title="Organizations" message={notice ?? ''} confirmText="OK" onConfirm={() => setNotice(null)} onClose={() => setNotice(null)} />
    </SafeAreaView>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  column: { padding: ELEARNING_GUTTER, gap: 12, paddingBottom: 48 },
  card: { gap: 8, padding: 14, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  heading: { color: colors.text, fontSize: 18, fontWeight: '800' },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  label: { color: colors.text, fontSize: 13, fontWeight: '700', marginTop: 4 },
  error: { color: colors.destructiveText, fontSize: 13, lineHeight: 18 },
  empty: { color: colors.mutedText, fontSize: 14, lineHeight: 20, padding: 14, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  line: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  chipSelected: { borderColor: colors.accent, backgroundColor: colors.successSurface },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, color: colors.text, backgroundColor: colors.control, fontSize: 15 },
});
