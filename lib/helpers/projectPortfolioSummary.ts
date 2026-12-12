type PortfolioProject = { status: string; totalTasks: number; completedTasks: number };
export type ProjectPortfolioSummary = { draft: number; active: number; paused: number; completed: number; archived: number; cancelled: number; openTasks: number; finishedTasks: number };

export function summarizeProjectPortfolio(projects: readonly PortfolioProject[]): ProjectPortfolioSummary {
  const summary: ProjectPortfolioSummary = { draft: 0, active: 0, paused: 0, completed: 0, archived: 0, cancelled: 0, openTasks: 0, finishedTasks: 0 };
  for (const project of projects) {
    if (project.status === 'completed') summary.completed += 1;
    else if (project.status === 'archived') summary.archived += 1;
    else if (project.status === 'cancelled') summary.cancelled += 1;
    else if (project.status === 'active') summary.active += 1;
    // Wave 2: 'paused' replaced the stored 'on-hold' (both counted until the migration runs).
    else if (project.status === 'paused' || project.status === 'on-hold') summary.paused += 1;
    else if (project.status === 'draft') summary.draft += 1;
    if (!['draft', 'active', 'paused', 'on-hold'].includes(project.status)) continue;
    const total = Number.isFinite(project.totalTasks) ? Math.max(0, project.totalTasks) : 0;
    const done = Number.isFinite(project.completedTasks) ? Math.min(total, Math.max(0, project.completedTasks)) : 0;
    summary.finishedTasks += done;
    summary.openTasks += total - done;
  }
  return summary;
}
