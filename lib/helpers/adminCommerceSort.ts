/**
 * "Sort by" options and filters for the commerce and jobs admin screens (products, jobs, couriers, pet adoption,
 * seller review), matching the website's sortable columns. Each option combines a column and a direction.
 * Built on listSort so text is case-insensitive, numbers natural, and empty values always last.
 */
import { compareDate, compareNumber, compareText, matchesQuery, type SortDirection } from './listSort';

export type SortOption<Value extends string> = { value: Value; label: string };
type Comparator<T> = (a: T, b: T, direction: SortDirection) => number;
type SortSpec<T> = { compare: Comparator<T>; direction: SortDirection };

/** Sorts a copy by the chosen option; ties fall back to `tieBreaker` (name A–Z). */
function sortWith<T, Value extends string>(items: readonly T[], value: Value, specs: { [option in Value]: SortSpec<T> }, tieBreaker: (a: T, b: T) => number): T[] {
  const spec = specs[value];
  return [...items].sort((a, b) => spec.compare(a, b, spec.direction) || tieBreaker(a, b));
}

/** Reads a sort value back from the filter sheet, falling back to the default. */
export function readSortOption<Value extends string>(options: readonly SortOption<Value>[], value: string | undefined, fallback: Value): Value {
  return options.find((option) => option.value === value)?.value ?? fallback;
}

/** True when there are no bounds; otherwise the date (ms, 0 = unknown) must exist and fall inside them. */
export function inDateBounds(millis: number, bounds: { startDate: Date | null; endDate: Date | null }): boolean {
  if (!bounds.startDate && !bounds.endDate) return true;
  if (!millis) return false;
  if (bounds.startDate && millis < bounds.startDate.getTime()) return false;
  if (bounds.endDate && millis > bounds.endDate.getTime()) return false;
  return true;
}

const isoMillis = (value: string | undefined | null): number => {
  if (!value) return 0;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};

// ── Products ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export type AdminProductSort = 'newest' | 'oldest' | 'name_asc' | 'name_desc' | 'price_asc' | 'price_desc' | 'seller_asc' | 'category_asc';
export const DEFAULT_ADMIN_PRODUCT_SORT: AdminProductSort = 'newest';
export const ADMIN_PRODUCT_SORT_OPTIONS: SortOption<AdminProductSort>[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'price_asc', label: 'Price low–high' },
  { value: 'price_desc', label: 'Price high–low' },
  { value: 'seller_asc', label: 'Seller A–Z' },
  { value: 'category_asc', label: 'Category A–Z' },
];

/** price 0 means the listing has no price, so it sorts with the missing ones. */
export type SortableAdminProduct = { title: string; price: number; createdAtMs: number; sellerName: string; category: string };

export function sortAdminProducts<T extends SortableAdminProduct>(products: readonly T[], sort: AdminProductSort): T[] {
  const byDate: Comparator<T> = (a, b, direction) => compareDate(a.createdAtMs || null, b.createdAtMs || null, direction);
  const byName: Comparator<T> = (a, b, direction) => compareText(a.title, b.title, direction);
  const byPrice: Comparator<T> = (a, b, direction) => compareNumber(a.price > 0 ? a.price : null, b.price > 0 ? b.price : null, direction);
  return sortWith(products, sort, {
    newest: { compare: byDate, direction: 'descending' },
    oldest: { compare: byDate, direction: 'ascending' },
    name_asc: { compare: byName, direction: 'ascending' },
    name_desc: { compare: byName, direction: 'descending' },
    price_asc: { compare: byPrice, direction: 'ascending' },
    price_desc: { compare: byPrice, direction: 'descending' },
    seller_asc: { compare: (a, b, direction) => compareText(a.sellerName, b.sellerName, direction), direction: 'ascending' },
    category_asc: { compare: (a, b, direction) => compareText(a.category, b.category, direction), direction: 'ascending' },
  }, (a, b) => compareText(a.title, b.title, 'ascending'));
}

/** Distinct categories of the loaded products, A–Z, for the Category filter. */
export function productCategoryOptions(products: readonly { category: string }[]): SortOption<string>[] {
  const labels = new Map<string, string>();
  products.forEach((product) => {
    const label = product.category.trim();
    if (label && !labels.has(label.toLowerCase())) labels.set(label.toLowerCase(), label);
  });
  return [...labels.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => compareText(a.label, b.label, 'ascending'));
}

// ── Jobs ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export type AdminJobSort = 'newest' | 'oldest' | 'title_asc' | 'title_desc' | 'pay_desc' | 'pay_asc' | 'poster_asc';
export const DEFAULT_ADMIN_JOB_SORT: AdminJobSort = 'newest';
export const ADMIN_JOB_SORT_OPTIONS: SortOption<AdminJobSort>[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'title_asc', label: 'Title A–Z' },
  { value: 'title_desc', label: 'Title Z–A' },
  { value: 'pay_desc', label: 'Pay high–low' },
  { value: 'pay_asc', label: 'Pay low–high' },
  { value: 'poster_asc', label: 'Poster A–Z' },
];

export type SortableAdminJob = {
  title: string;
  type: string;
  status: string;
  category: string;
  posterName: string;
  posterUsername: string;
  createdAtSeconds: number;
  priceRange: { from: number; to: number } | null;
};

export function sortAdminJobs<T extends SortableAdminJob>(jobs: readonly T[], sort: AdminJobSort): T[] {
  const byDate: Comparator<T> = (a, b, direction) => compareNumber(a.createdAtSeconds || null, b.createdAtSeconds || null, direction);
  const byTitle: Comparator<T> = (a, b, direction) => compareText(a.title, b.title, direction);
  const byPay: Comparator<T> = (a, b, direction) => compareNumber(a.priceRange?.from, b.priceRange?.from, direction);
  return sortWith(jobs, sort, {
    newest: { compare: byDate, direction: 'descending' },
    oldest: { compare: byDate, direction: 'ascending' },
    title_asc: { compare: byTitle, direction: 'ascending' },
    title_desc: { compare: byTitle, direction: 'descending' },
    pay_desc: { compare: byPay, direction: 'descending' },
    pay_asc: { compare: byPay, direction: 'ascending' },
    poster_asc: { compare: (a, b, direction) => compareText(a.posterName, b.posterName, direction), direction: 'ascending' },
  }, (a, b) => compareText(a.title, b.title, 'ascending'));
}

export type AdminJobFilters = { query: string; status: string; type: string; bounds: { startDate: Date | null; endDate: Date | null } };

export function filterAdminJobs<T extends SortableAdminJob>(jobs: readonly T[], filters: AdminJobFilters): T[] {
  return jobs.filter((job) => matchesQuery(filters.query, job.title, job.posterName, job.posterUsername, job.category)
    && (filters.status === 'all' || job.status === filters.status)
    && (filters.type === 'all' || job.type === filters.type)
    && inDateBounds(job.createdAtSeconds * 1000, filters.bounds));
}

// ── Review queues ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Queues default to oldest first: whoever has waited longest is reviewed first. */
export type AdminQueueSort = 'oldest' | 'newest' | 'name_asc' | 'name_desc';
export const DEFAULT_ADMIN_QUEUE_SORT: AdminQueueSort = 'oldest';
export const ADMIN_QUEUE_SORT_OPTIONS: SortOption<AdminQueueSort>[] = [
  { value: 'oldest', label: 'Oldest first' },
  { value: 'newest', label: 'Newest first' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
];

function queueSpecs<T>(millis: (item: T) => number, name: (item: T) => string): { [option in AdminQueueSort]: SortSpec<T> } {
  const byDate: Comparator<T> = (a, b, direction) => compareNumber(millis(a) || null, millis(b) || null, direction);
  const byName: Comparator<T> = (a, b, direction) => compareText(name(a), name(b), direction);
  return {
    oldest: { compare: byDate, direction: 'ascending' },
    newest: { compare: byDate, direction: 'descending' },
    name_asc: { compare: byName, direction: 'ascending' },
    name_desc: { compare: byName, direction: 'descending' },
  };
}

export type AdminCourierSort = AdminQueueSort | 'price_asc' | 'price_desc';
export const ADMIN_COURIER_SORT_OPTIONS: SortOption<AdminCourierSort>[] = [
  ...ADMIN_QUEUE_SORT_OPTIONS,
  { value: 'price_asc', label: 'Price low–high' },
  { value: 'price_desc', label: 'Price high–low' },
];

export type SortableAdminCourier = {
  businessName: string;
  contactName: string;
  description: string;
  phone: string;
  email?: string;
  serviceAreas: readonly string[];
  vehicles: readonly string[];
  startingPrice?: number;
  createdAt: string;
};

export function sortAdminCouriers<T extends SortableAdminCourier>(couriers: readonly T[], sort: AdminCourierSort): T[] {
  const byPrice: Comparator<T> = (a, b, direction) => compareNumber(a.startingPrice, b.startingPrice, direction);
  return sortWith(couriers, sort, {
    ...queueSpecs<T>((courier) => isoMillis(courier.createdAt), (courier) => courier.businessName),
    price_asc: { compare: byPrice, direction: 'ascending' },
    price_desc: { compare: byPrice, direction: 'descending' },
  }, (a, b) => compareText(a.businessName, b.businessName, 'ascending'));
}

export function filterAdminCouriers<T extends SortableAdminCourier>(couriers: readonly T[], filters: { query: string; vehicle: string; bounds: { startDate: Date | null; endDate: Date | null } }): T[] {
  return couriers.filter((courier) => matchesQuery(filters.query, courier.businessName, courier.contactName, courier.description, courier.phone, courier.email, ...courier.serviceAreas)
    && (filters.vehicle === 'all' || courier.vehicles.includes(filters.vehicle))
    && inDateBounds(isoMillis(courier.createdAt), filters.bounds));
}

export type SortableAdminPet = { name: string; petType: string; breed?: string; location: string; description: string; createdAt?: string };

export function sortAdminPets<T extends SortableAdminPet>(pets: readonly T[], sort: AdminQueueSort): T[] {
  return sortWith(pets, sort, queueSpecs<T>((pet) => isoMillis(pet.createdAt), (pet) => pet.name), (a, b) => compareText(a.name, b.name, 'ascending'));
}

export function filterAdminPets<T extends SortableAdminPet>(pets: readonly T[], filters: { query: string; petType: string; bounds: { startDate: Date | null; endDate: Date | null } }): T[] {
  return pets.filter((pet) => matchesQuery(filters.query, pet.name, pet.breed, pet.location, pet.description, pet.petType)
    && (filters.petType === 'all' || pet.petType === filters.petType)
    && inDateBounds(isoMillis(pet.createdAt), filters.bounds));
}

export type SortableSellerApplication = { storeName: string; name: string; email: string; phone: string; submittedAtMs: number | null };

export function sortSellerApplications<T extends SortableSellerApplication>(applications: readonly T[], sort: AdminQueueSort): T[] {
  return sortWith(applications, sort, queueSpecs<T>((application) => application.submittedAtMs ?? 0, (application) => application.storeName), (a, b) => compareText(a.storeName, b.storeName, 'ascending'));
}

export function filterSellerApplications<T extends SortableSellerApplication>(applications: readonly T[], filters: { query: string; bounds: { startDate: Date | null; endDate: Date | null } }): T[] {
  return applications.filter((application) => matchesQuery(filters.query, application.storeName, application.name, application.email, application.phone)
    && inDateBounds(application.submittedAtMs ?? 0, filters.bounds));
}
