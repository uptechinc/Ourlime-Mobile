export const EHUB_CATALOG_FULFILMENT_OPTIONS = [
  { value: 'any', label: 'Any fulfilment' },
  { value: 'delivery', label: 'Delivery available' },
  { value: 'pickup', label: 'Pickup available' },
] as const;

export const EHUB_CATALOG_PRICE_OPTIONS = [
  { value: 'any', label: 'Any price' },
  { value: '100', label: 'TT$100 or less' },
  { value: '500', label: 'TT$500 or less' },
  { value: '1000', label: 'TT$1,000 or less' },
] as const;

export type EHubCatalogFulfilment = (typeof EHUB_CATALOG_FULFILMENT_OPTIONS)[number]['value'];
export type EHubCatalogBudget = (typeof EHUB_CATALOG_PRICE_OPTIONS)[number]['value'];

type FulfilmentAvailability = { deliveryAvailable: boolean; pickupAvailable: boolean };

export function matchesEHubCatalogFilters(
  product: FulfilmentAvailability,
  price: number,
  fulfilment: EHubCatalogFulfilment,
  budget: EHubCatalogBudget,
): boolean {
  return (fulfilment !== 'delivery' || product.deliveryAvailable)
    && (fulfilment !== 'pickup' || product.pickupAvailable)
    && (budget === 'any' || price <= Number(budget));
}

export type EHubCatalogFilters = {
  search?: string;
  category?: string;
  fulfilment?: EHubCatalogFulfilment;
  budget?: EHubCatalogBudget;
};

export function getEHubCatalogFilterQuery(filters: EHubCatalogFilters): string {
  const query = new URLSearchParams();
  if (filters.search?.trim()) query.set('search', filters.search.trim().slice(0, 120));
  if (filters.category) query.set('category', filters.category);
  if (filters.fulfilment && filters.fulfilment !== 'any') query.set('fulfilment', filters.fulfilment);
  if (filters.budget && filters.budget !== 'any') query.set('budget', filters.budget);
  return query.toString();
}

export function readEHubCatalogFilters(query: URLSearchParams): EHubCatalogFilters | null {
  const search = query.get('search')?.trim() ?? '';
  const category = query.get('category')?.trim() ?? '';
  const fulfilment = EHUB_CATALOG_FULFILMENT_OPTIONS.find(({ value }) => value === (query.get('fulfilment') ?? 'any'))?.value;
  const budget = EHUB_CATALOG_PRICE_OPTIONS.find(({ value }) => value === (query.get('budget') ?? 'any'))?.value;
  if (!fulfilment || !budget || search.length > 120 || category.length > 100) return null;
  return { search: search.toLowerCase(), category, fulfilment, budget };
}

export function matchesEHubCatalogSearch(
  product: FulfilmentAvailability & { title: string; category: string; storeName: string; description: string },
  price: number,
  filters: EHubCatalogFilters,
): boolean {
  return (!filters.category || product.category === filters.category)
    && (!filters.search || [product.title, product.category, product.storeName, product.description]
      .some((value) => value.toLowerCase().includes(filters.search ?? '')))
    && matchesEHubCatalogFilters(product, price, filters.fulfilment ?? 'any', filters.budget ?? 'any');
}
