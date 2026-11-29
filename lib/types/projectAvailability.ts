export type ProjectAvailability = {
  canEdit: boolean;
  myRevision: number;
  weeklyHours: Record<string, number>;
  /** Additive: optional availability features the server has switched on. Omitted while the flag is off and by older servers. */
  features?: { crossProjectAvailability: boolean };
};
export type ProjectAvailabilityInput =
  | { action: 'get'; projectId: string }
  | { action: 'save'; projectId: string; expectedRevision: number; weeklyHours: number | null };

/** EPROJECTS_CROSS_PROJECT_AVAILABILITY: the signed-in person's own view across their projects. Never shown to others. */
export const MY_SHARED_HOURS_PROJECT_LIMIT = 50;
export const MY_SHARED_HOURS_DUE_DAYS = 7;
export type MySharedHoursTask = { taskId: string; title: string; dueDate: string; overdue: boolean };
export type MySharedHoursProject = {
  projectId: string;
  name: string;
  weeklyHours: number | null;
  dueSoon: MySharedHoursTask[];
  /** More open work is due than the list shows. */
  dueSoonTruncated: boolean;
};
export type MySharedHours = {
  totalWeeklyHours: number;
  projects: MySharedHoursProject[];
  /** More than MY_SHARED_HOURS_PROJECT_LIMIT active projects: only the first ones are shown. */
  truncated: boolean;
};

/** Whether managers of this project may see the caller's total weekly hours shared in their other projects. */
export type ProjectAllocationConsent = { shared: boolean; revision: number; canChange: boolean; canView: boolean };
/** Managers only: one number per consenting member, never project names. */
export type ProjectAllocationView = {
  committedElsewhere: Record<string, number>;
  /** More consenting members than one request covers. */
  truncated: boolean;
};

export type ProjectAllocationInput =
  | { action: 'my_hours' }
  | { action: 'allocation_get'; projectId: string }
  | { action: 'allocation_consent'; projectId: string; shared: boolean; expectedRevision: number }
  | { action: 'allocation_view'; projectId: string };
