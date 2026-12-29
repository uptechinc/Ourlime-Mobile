import { CalendarDays, Milestone as MilestoneIcon, UserRound, Users } from 'lucide-react-native';
import PriorityFlag from '@/components/projectManagement/work/pickers/PriorityFlag';
import StatusMark from '@/components/projectManagement/work/pickers/StatusMark';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { TaskGroupMark as Mark } from '@/lib/services/ProjectTaskGroupRules';

/** The icon in front of a group's name. */
export default function TaskGroupMark({ mark }: { mark: Mark }) {
  const { colors } = useAppTheme();
  if (mark.kind === 'status') return <StatusMark status={mark.status} size={18} />;
  if (mark.kind === 'person') return <UserAvatar userId={mark.person.id} profileImage={mark.person.avatar} firstName={mark.person.name} size={22} />;
  if (mark.kind === 'everyone') return <Users size={18} color={colors.icon} />;
  if (mark.kind === 'nobody') return <UserRound size={18} color={colors.mutedText} />;
  if (mark.kind === 'due') return <CalendarDays size={18} color={colors.icon} />;
  if (mark.kind === 'priority') return <PriorityFlag priority={mark.priority} />;
  return <MilestoneIcon size={18} color={colors.icon} />;
}
