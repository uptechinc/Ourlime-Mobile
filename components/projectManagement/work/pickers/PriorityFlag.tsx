import { Flag } from 'lucide-react-native';
import { priorityColor } from '@/components/projectManagement/projectFormat';
import type { Priority } from '@/lib/types/project';

type PriorityFlagProps = { priority: Priority; size?: number };

/** The mark of a priority: filled for the two that need attention. */
export default function PriorityFlag({ priority, size = 18 }: PriorityFlagProps) {
  const color = priorityColor(priority);
  return <Flag size={size} color={color} fill={priority === 'urgent' || priority === 'high' ? color : 'none'} />;
}
