import { Ban, CheckCircle2, Circle, CircleDot, MinusCircle } from 'lucide-react-native';
import type { WorkflowStatus } from '@/lib/types/project';

type StatusMarkProps = { status: Pick<WorkflowStatus, 'color' | 'category'>; size?: number };

/** A status as a shape and its colour, so it does not depend on colour alone. */
export default function StatusMark({ status, size = 20 }: StatusMarkProps) {
  if (status.category === 'done') return <CheckCircle2 size={size} color={status.color} />;
  if (status.category === 'in-progress') return <CircleDot size={size} color={status.color} />;
  if (status.category === 'blocked') return <MinusCircle size={size} color={status.color} />;
  if (status.category === 'cancelled') return <Ban size={size} color={status.color} />;
  return <Circle size={size} color={status.color} />;
}
