import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useCommunityLearning } from '@/lib/hooks/useCommunityLearning';
import { readCourseReference } from '@/lib/services/CourseStaffingService';

type CommunityLearningWorkspaceProps = { communityId: string };
type CommunityLearningButtonProps = { label: string; selected?: boolean; disabled?: boolean; onPress: () => void };

function CommunityLearningButton({ label, selected, disabled, onPress }: CommunityLearningButtonProps) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
    style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, backgroundColor: selected ? colors.successSurface : colors.surface, opacity: disabled ? 0.55 : 1 }}>
    <Text style={{ color: colors.text, fontWeight: '700' }}>{label}</Text>
  </Pressable>;
}

export default function CommunityLearningWorkspace({ communityId }: CommunityLearningWorkspaceProps) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const learning = useCommunityLearning(communityId);
  const [courseId, setCourseId] = useState('');
  const [cohortId, setCohortId] = useState('');
  const [otherCourse, setOtherCourse] = useState('');
  const otherCourseId = readCourseReference(otherCourse);
  const handleOtherCourse = async () => {
    if (otherCourseId && await learning.run({ action: 'link', communityId, courseId: otherCourseId })) setOtherCourse('');
  };
  const handleCourse = (id: string) => {
    setCourseId(id);
    setCohortId('');
    void learning.run({ action: 'cohorts', communityId, courseId: id });
  };
  const handleLink = async () => {
    if (await learning.run({ action: 'link', communityId, courseId, ...(cohortId ? { cohortId } : {}) })) {
      setCourseId('');
      setCohortId('');
    }
  };
  const { data, error, isWorking, isLoading, notice } = learning;
  return <View style={{ gap: 12, padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: colors.surface }}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 19 }}>Learning</Text>
    {isLoading ? <ActivityIndicator accessibilityLabel="Loading courses" /> : null}
    {error ? <><Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text>
      <CommunityLearningButton label="Reload" onPress={() => void learning.load()} /></> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{notice}</Text> : null}
    {data && !isLoading ? <>
      <Text style={{ color: colors.secondaryText }}>Open a course to check eligibility, enroll, and choose a class.</Text>
      {data.canManage ? <CommunityLearningButton label={data.enabled ? 'Turn off Learning' : 'Turn on Learning'} disabled={isWorking}
        onPress={() => void learning.run({ action: 'set_enabled', communityId, enabled: !data.enabled })} /> : null}
      {data.enabled ? <>
        {data.links.length === 0 ? <Text style={{ color: colors.secondaryText }}>No courses linked yet.</Text> : null}
        {data.links.map((item) => <View key={item.id} style={{ gap: 8, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}>
          {item.available ? <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/eLearning/courses/[courseId]', params: { courseId: item.courseId, ...(item.cohortId ? { cohort: item.cohortId } : {}) } })}>
            <Text style={{ color: colors.accentText, fontWeight: '700', paddingVertical: 8 }}>{item.title}{item.cohortName ? ` · ${item.cohortName}` : ''}</Text>
          </Pressable> : <Text style={{ color: colors.secondaryText }}>{item.title}</Text>}
          {data.canManage ? <CommunityLearningButton label={`Remove link to ${item.title}`} disabled={isWorking}
            onPress={() => void learning.run({ action: 'unlink', communityId, linkId: item.id })} /> : null}
        </View>)}
        {data.canManage ? <View style={{ gap: 8 }}>
          {learning.courses === null ? <CommunityLearningButton label="Link one of my published courses" disabled={isWorking}
            onPress={() => void learning.run({ action: 'courses', communityId })} /> : learning.courses.length ? <>
            <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Choose a course</Text>
            {learning.courses.map((course) => <CommunityLearningButton key={course.id} label={course.title} selected={courseId === course.id}
              disabled={isWorking} onPress={() => handleCourse(course.id)} />)}
            {courseId && learning.cohorts?.length ? <>
              <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Choose a class (optional)</Text>
              <CommunityLearningButton label="Course only" selected={!cohortId} onPress={() => setCohortId('')} />
              {learning.cohorts.map((cohort) => <CommunityLearningButton key={cohort.id} label={cohort.title} selected={cohortId === cohort.id}
                disabled={isWorking} onPress={() => setCohortId(cohort.id)} />)}
            </> : null}
            <CommunityLearningButton label="Add link" disabled={!courseId || isWorking} onPress={() => void handleLink()} />
          </> : <Text style={{ color: colors.secondaryText }}>You have no published courses available to link.</Text>}
          <Text nativeID="community-learning-other-label" style={{ color: colors.text, fontWeight: '700' }}>Link another instructor&apos;s course</Text>
          <TextInput value={otherCourse} onChangeText={setOtherCourse} editable={!isWorking} autoCapitalize="none" autoCorrect={false} maxLength={300}
            accessibilityLabel="Course link" accessibilityLabelledBy="community-learning-other-label" placeholder="Paste the course link" placeholderTextColor={colors.secondaryText}
            style={{ minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, color: colors.text, backgroundColor: colors.surface }} />
          <Text style={{ color: colors.secondaryText }}>Its instructor may need to approve it first. Linking only lists the course; members still enroll on their own.</Text>
          <CommunityLearningButton label="Link course" disabled={!otherCourseId || isWorking} onPress={() => void handleOtherCourse()} />
          {data.pendingRequests?.length ? <>
            <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Waiting for the instructor</Text>
            {data.pendingRequests.map((request) => <Text key={request.id} style={{ color: colors.secondaryText }}>{request.title}</Text>)}
          </> : null}
        </View> : null}
      </> : <Text style={{ color: colors.secondaryText }}>This Community has not enabled Learning.</Text>}
    </> : null}
  </View>;
}
