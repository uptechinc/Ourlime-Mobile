import { Redirect, useLocalSearchParams, type Href } from 'expo-router';

/**
 * The website's /eLearning/instructor/classes (teaching invitations) and /eLearning/instructor/classes?course=<id>
 * (a course's classes), as notification links open them in the app: the invitations live on the instructor dashboard.
 */
export default function InstructorClassesRedirect() {
  const { course } = useLocalSearchParams<{ course?: string }>();
  if (typeof course === 'string' && /^[A-Za-z0-9_-]{1,150}$/.test(course)) {
    return <Redirect href={{ pathname: '/eLearning/instructor/classes/[courseId]', params: { courseId: course } }} />;
  }
  return <Redirect href={'/eLearning/instructor' as Href} />;
}
