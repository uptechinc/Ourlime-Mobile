import { Clock, Download, Eye, FileText, Info, Milestone, Package, Scale, Users, type LucideIcon } from 'lucide-react-native';
import ProjectActionSheet from '@/components/projectManagement/ProjectActionSheet';
import { ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ProjectViewId } from '@/lib/services/ProjectViewPreferenceService';
import type { ProjectModuleFlags } from '@/lib/types/project';

type RecordView = { id: ProjectViewId; label: string; icon: LucideIcon; module?: keyof ProjectModuleFlags };
const RECORD_VIEWS: readonly RecordView[] = [
  { id: 'overview', label: 'Overview', icon: Info }, { id: 'milestones', label: 'Milestones', icon: Milestone }, { id: 'people', label: 'People', icon: Users }, { id: 'files', label: 'Files', icon: FileText },
  { id: 'deliverables', label: 'Deliverables', icon: Package, module: 'deliverables' }, { id: 'registers', label: 'Risks and decisions', icon: Scale, module: 'registers' },
  { id: 'clients', label: 'Clients and reviewers', icon: Eye, module: 'stakeholders' }, { id: 'time', label: 'Time log', icon: Clock, module: 'time' }, { id: 'report', label: 'Report and export', icon: Download },
];

export const recordViewLabel = (view: ProjectViewId): string => RECORD_VIEWS.find((entry) => entry.id === view)?.label ?? '';

/** Whether a view can be opened: a remembered or linked one may belong to a module that is switched off. */
export function isViewOn(view: ProjectViewId, modules: ProjectModuleFlags): boolean {
  if (view === 'timeline') return modules.timeline;
  const record = RECORD_VIEWS.find((entry) => entry.id === view);
  return !record?.module || modules[record.module];
}

type ProjectMoreSheetProps = { visible: boolean; view: ProjectViewId; modules: ProjectModuleFlags; onSelect: (view: ProjectViewId) => void; onClose: () => void };

/** The project's records, behind "More" in the view bar. */
export default function ProjectMoreSheet({ visible, view, modules, onSelect, onClose }: ProjectMoreSheetProps) {
  const { colors } = useAppTheme();
  return (
    <ProjectActionSheet visible={visible} title="More" onClose={onClose}>
      {RECORD_VIEWS.filter((entry) => isViewOn(entry.id, modules)).map(({ id, label, icon: Icon }) => (
        <ProjectSheetRow key={id} label={label} isSelected={id === view} icon={<Icon size={18} color={id === view ? colors.accentText : colors.icon} />} onPress={() => { onClose(); onSelect(id); }} />
      ))}
    </ProjectActionSheet>
  );
}
