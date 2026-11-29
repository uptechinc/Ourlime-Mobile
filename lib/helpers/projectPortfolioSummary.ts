type PortfolioProject = { status: string; totalTasks: number; completedTasks: number };
export type ProjectPortfolioSummary = { active: number; paused: number; completed: number; archived: number; cancelled: number; openTasks: number; finishedTasks: number };

export function summarizeProjectPortfolio(projects: readonly PortfolioProject[]): ProjectPortfolioSummary {
  const summary: ProjectPortfolioSummary = { active: 0, paused: 0, completed: 0, archived: 0, cancelled: 0, openTasks: 0, finishedTasks: 0 };
  for (const project of projects) {
    if (project.status === 'completed') summary.completed += 1;
    else if (project.status === 'archived') summary.archived += 1;
    else if (project.status === 'cancelled') summary.cancelled += 1;
    else if (project.status === 'active') summary.active += 1;
    else if (project.status === 'on-hold') summary.paused += 1;
    if (project.status !== 'active' && project.status !== 'on-hold') continue;
    const total = Number.isFinite(project.totalTasks) ? Math.max(0, project.totalTasks) : 0;
    const done = Number.isFinite(project.completedTasks) ? Math.min(total, Math.max(0, project.completedTasks)) : 0;
    summary.finishedTasks += done;
    summary.openTasks += total - done;
  }
  return summary;
}
