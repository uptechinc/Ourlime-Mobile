export type ProjectResourceKind = 'equipment' | 'space';

export const PROJECT_RESOURCE_KINDS: { value: ProjectResourceKind; label: string }[] = [
  { value: 'equipment', label: 'Equipment' }, { value: 'space', label: 'Space' },
];

export type ProjectResourceBooking = {
  id: string;
  kind: ProjectResourceKind;
  resourceName: string;
  purpose: string;
  start: string;
  end: string;
  /** Present together for reservations that cross a calendar day. */
  startDate?: string;
  endDate?: string;
  quantity?: number;
};

export type ProjectResourceInventoryItem = {
  id: string;
  kind: ProjectResourceKind;
  resourceName: string;
  notes: string;
  archived: boolean;
  stock?: number;
  /** Present when this item counts against one of the project owner's library resources (EPROJECTS_RESOURCE_LIBRARY). */
  libraryLink?: ProjectResourceLibraryLink;
};

/** The shared stock that applies while an inventory item is linked to the owner's resource library. */
export type ProjectResourceLibraryLink = { stock: number; archived: boolean };

/** Time another of the owner's projects holds a linked resource. It never names that project or its reservation. */
export type ProjectResourceSharedBlock = { kind: ProjectResourceKind; resourceName: string; start: string; end: string; quantity: number };

export type ProjectResourceInventory = { revision: number; items: ProjectResourceInventoryItem[] };

export type ProjectResourceSchedule = {
  date: string;
  revision: number;
  canEdit: boolean;
  rangeVersion?: 1;
  quantityVersion?: 1;
  overCapacity?: { resourceName: string; kind: ProjectResourceKind; peak: number; stock: number }[];
  inventory?: ProjectResourceInventory;
  bookings: ProjectResourceBooking[];
  /** Additive: which optional resource features the server has switched on. Omitted while the flag is off and by older servers. */
  features?: { resourceLibrary: boolean };
  /** True for the project owner while the resource library is on and the project is active. */
  canLinkLibrary?: boolean;
  /** Managers only: "unavailable (another of the owner's projects)" blocks for linked resources on this day. */
  sharedBlocks?: ProjectResourceSharedBlock[];
};

export type ProjectResourceInput = { projectId: string; date: string; rangeVersion?: 1; quantityVersion?: 1; includeInventory?: true } & (
  | { action: 'get' }
  | { action: 'save'; expectedRevision: number; booking: ProjectResourceBooking }
  | { action: 'remove'; expectedRevision: number; bookingId: string }
  | { action: 'save_inventory'; expectedInventoryRevision: number; item: ProjectResourceInventoryItem }
);

export const PROJECT_RESOURCE_LIBRARY_ITEM_LIMIT = 50;
export const PROJECT_RESOURCE_LIBRARY_LINKS_PER_ITEM = 10;
export const PROJECT_RESOURCE_LIBRARY_TOTAL_LINKS = 50;

/** A named resource one person owns above their projects. Links name only projects the person still owns. */
export type ProjectResourceLibraryItem = {
  id: string;
  kind: ProjectResourceKind;
  resourceName: string;
  notes: string;
  stock: number;
  archived: boolean;
  links: { projectId: string; projectName: string; inventoryItemId: string }[];
};

export type ProjectResourceLibrary = { revision: number; items: ProjectResourceLibraryItem[] };

export type ProjectResourceLibraryInput =
  | { action: 'library_get' }
  | { action: 'library_save'; expectedLibraryRevision: number; item: Omit<ProjectResourceLibraryItem, 'links'> }
  | {
    action: 'library_link'; projectId: string; inventoryItemId: string; libraryItemId: string;
    expectedLibraryRevision: number; expectedInventoryRevision: number; createFromInventory?: true;
  }
  | { action: 'library_unlink'; projectId: string; libraryItemId: string; expectedLibraryRevision: number };

export function newProjectResourceId(): string {
  return `resource_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
}

export function isProjectResourceTime(time: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export const PROJECT_RESOURCE_MAX_DATES = 14;
export const PROJECT_RESOURCE_MAX_QUANTITY = 999;

export function isProjectResourceQuantity(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 1 && value <= PROJECT_RESOURCE_MAX_QUANTITY;
}
const DAY_MS = 86_400_000;

function dateMillis(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const millis = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 10) === date ? millis : NaN;
}

export function isProjectResourceDate(date: string): boolean {
  return Number.isFinite(dateMillis(date));
}

export function latestProjectResourceDate(startDate: string): string {
  return new Date(Math.min(dateMillis(startDate) + (PROJECT_RESOURCE_MAX_DATES - 1) * DAY_MS, dateMillis('9999-12-31'))).toISOString().slice(0, 10);
}

/** Calendar days with positive occupancy. Midnight at the end does not reserve the next day. */
export function projectResourceDates(startDate: string, endDate: string, start: string, end: string): string[] {
  const startDay = dateMillis(startDate);
  const span = (dateMillis(endDate) - startDay) / DAY_MS;
  if (!Number.isInteger(span) || span < 0 || span >= PROJECT_RESOURCE_MAX_DATES
    || !isProjectResourceTime(start) || !isProjectResourceTime(end) || (span === 0 && start >= end)) return [];
  const length = span + (end === '00:00' ? 0 : 1);
  return Array.from({ length }, (_, index) => new Date(startDay + index * DAY_MS).toISOString().slice(0, 10));
}

export function projectResourceTimingLabel(booking: ProjectResourceBooking): string {
  if (!booking.startDate || !booking.endDate) return `${booking.start} to ${booking.end}`;
  const format = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return `${format.format(dateMillis(booking.startDate))} at ${booking.start} to ${format.format(dateMillis(booking.endDate))} at ${booking.end}`;
}
