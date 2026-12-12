export const PROJECT_TASK_SEARCH_PROJECT_LIMIT = 250;
export type ProjectTaskSearchCursor = { projectIndex: number; after?: string };
export type ProjectTaskSearchInput = { projectIds: string[]; term: string; cursor?: ProjectTaskSearchCursor };
export type ProjectTaskSearchHit = { projectId: string; projectName: string; taskId: string; title: string; status: 'todo' | 'in-progress' | 'blocked' | 'done' | 'cancelled' };
export type ProjectTaskSearchPage = { items: ProjectTaskSearchHit[]; cursor: ProjectTaskSearchCursor | null };
