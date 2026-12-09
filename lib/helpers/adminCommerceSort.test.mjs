import { describe, expect, test } from 'bun:test';
const {
  ADMIN_COURIER_SORT_OPTIONS, ADMIN_JOB_SORT_OPTIONS, ADMIN_PRODUCT_SORT_OPTIONS, DEFAULT_ADMIN_JOB_SORT, DEFAULT_ADMIN_PRODUCT_SORT, DEFAULT_ADMIN_QUEUE_SORT,
  filterAdminCouriers, filterAdminJobs, filterAdminPets, filterSellerApplications, inDateBounds, productCategoryOptions, readSortOption,
  sortAdminCouriers, sortAdminJobs, sortAdminPets, sortAdminProducts, sortSellerApplications,
} = await import('./adminCommerceSort.ts');

const noBounds = { startDate: null, endDate: null };
const pick = (list, key) => list.map((item) => item[key]).join(',');

describe('adminCommerceSort helpers', () => {
  test('readSortOption falls back to the default', () => {
    expect(readSortOption(ADMIN_PRODUCT_SORT_OPTIONS, 'price_desc', DEFAULT_ADMIN_PRODUCT_SORT)).toBe('price_desc');
    expect(readSortOption(ADMIN_PRODUCT_SORT_OPTIONS, 'bogus', DEFAULT_ADMIN_PRODUCT_SORT)).toBe('newest');
    expect(readSortOption(ADMIN_JOB_SORT_OPTIONS, undefined, DEFAULT_ADMIN_JOB_SORT)).toBe('newest');
    expect(ADMIN_COURIER_SORT_OPTIONS.map((option) => option.value)).toContain('price_asc');
  });

  test('inDateBounds: open bounds pass, unknown dates fail once bounded', () => {
    expect(inDateBounds(0, noBounds)).toBe(true);
    expect(inDateBounds(0, { startDate: new Date(1000), endDate: null })).toBe(false);
    expect(inDateBounds(5000, { startDate: new Date(1000), endDate: new Date(6000) })).toBe(true);
    expect(inDateBounds(7000, { startDate: new Date(1000), endDate: new Date(6000) })).toBe(false);
  });
});

describe('products', () => {
  const products = [
    { title: 'Bike', price: 150, createdAtMs: 2000, sellerName: 'Zoe', category: 'Sports' },
    { title: 'apple watch', price: 400, createdAtMs: 3000, sellerName: 'Al', category: 'electronics' },
    { title: 'Chair', price: 0, createdAtMs: 0, sellerName: '', category: 'Electronics' },
  ];
  test('newest first by default, undated last', () => {
    expect(pick(sortAdminProducts(products, 'newest'), 'title')).toBe('apple watch,Bike,Chair');
    expect(pick(sortAdminProducts(products, 'oldest'), 'title')).toBe('Bike,apple watch,Chair');
  });
  test('price ignores missing (0) prices in both directions', () => {
    expect(pick(sortAdminProducts(products, 'price_asc'), 'title')).toBe('Bike,apple watch,Chair');
    expect(pick(sortAdminProducts(products, 'price_desc'), 'title')).toBe('apple watch,Bike,Chair');
  });
  test('name and seller sort case-insensitively, blanks last', () => {
    expect(pick(sortAdminProducts(products, 'name_desc'), 'title')).toBe('Chair,Bike,apple watch');
    expect(pick(sortAdminProducts(products, 'seller_asc'), 'title')).toBe('apple watch,Bike,Chair');
  });
  test('category options are distinct regardless of case', () => {
    expect(productCategoryOptions(products)).toEqual([{ value: 'electronics', label: 'electronics' }, { value: 'sports', label: 'Sports' }]);
  });
});

describe('jobs', () => {
  const jobs = [
    { title: 'Cook', type: 'quickTask', status: 'published', category: 'Food', posterName: 'Mia', posterUsername: 'mia', createdAtSeconds: 100, priceRange: { from: 50, to: 80 } },
    { title: 'Accountant', type: 'professional', status: 'pending_review', category: '', posterName: 'Ben', posterUsername: '', createdAtSeconds: 300, priceRange: null },
    { title: 'Builder', type: 'professional', status: 'rejected', category: '', posterName: '', posterUsername: '', createdAtSeconds: 200, priceRange: { from: 20, to: 20 } },
  ];
  test('sorts', () => {
    expect(pick(sortAdminJobs(jobs, 'newest'), 'title')).toBe('Accountant,Builder,Cook');
    expect(pick(sortAdminJobs(jobs, 'pay_desc'), 'title')).toBe('Cook,Builder,Accountant');
    expect(pick(sortAdminJobs(jobs, 'poster_asc'), 'title')).toBe('Accountant,Cook,Builder');
  });
  test('filters by type, status, posted date and search', () => {
    const base = { query: '', status: 'all', type: 'all', bounds: noBounds };
    expect(pick(filterAdminJobs(jobs, { ...base, type: 'professional' }), 'title')).toBe('Accountant,Builder');
    expect(pick(filterAdminJobs(jobs, { ...base, status: 'rejected' }), 'title')).toBe('Builder');
    expect(pick(filterAdminJobs(jobs, { ...base, bounds: { startDate: new Date(150_000), endDate: null } }), 'title')).toBe('Accountant,Builder');
    expect(pick(filterAdminJobs(jobs, { ...base, query: 'MIA' }), 'title')).toBe('Cook');
  });
});

describe('review queues', () => {
  test('couriers: oldest registration first, price and vehicle', () => {
    const couriers = [
      { businessName: 'Swift', contactName: 'S', description: '', phone: '1', serviceAreas: ['arima'], vehicles: ['car'], startingPrice: 30, createdAt: '2026-02-01T00:00:00Z' },
      { businessName: 'Bolt', contactName: 'B', description: '', phone: '2', serviceAreas: [], vehicles: ['van'], createdAt: '2026-01-01T00:00:00Z' },
    ];
    expect(pick(sortAdminCouriers(couriers, DEFAULT_ADMIN_QUEUE_SORT), 'businessName')).toBe('Bolt,Swift');
    expect(pick(sortAdminCouriers(couriers, 'price_asc'), 'businessName')).toBe('Swift,Bolt');
    expect(pick(filterAdminCouriers(couriers, { query: '', vehicle: 'van', bounds: noBounds }), 'businessName')).toBe('Bolt');
    expect(pick(filterAdminCouriers(couriers, { query: 'ARIMA', vehicle: 'all', bounds: noBounds }), 'businessName')).toBe('Swift');
  });
  test('pets: oldest first, type filter', () => {
    const pets = [
      { name: 'Rex', petType: 'Dogs', location: 'Arima', description: '', createdAt: '2026-02-01T00:00:00Z' },
      { name: 'Tom', petType: 'Cats', location: 'Couva', description: '', createdAt: '2026-01-01T00:00:00Z' },
      { name: 'Ace', petType: 'Dogs', location: 'Penal', description: '' },
    ];
    expect(pick(sortAdminPets(pets, 'oldest'), 'name')).toBe('Tom,Rex,Ace');
    expect(pick(sortAdminPets(pets, 'newest'), 'name')).toBe('Rex,Tom,Ace');
    expect(pick(filterAdminPets(pets, { query: '', petType: 'Dogs', bounds: noBounds }), 'name')).toBe('Rex,Ace');
  });
  test('seller applications: submitted date, search', () => {
    const applications = [
      { storeName: 'B Store', name: 'Bea', email: '', phone: '', submittedAtMs: 20 },
      { storeName: 'A Store', name: 'Ann', email: 'ann@example.test', phone: '', submittedAtMs: 10 },
      { storeName: 'C Store', name: 'Cy', email: '', phone: '', submittedAtMs: null },
    ];
    expect(pick(sortSellerApplications(applications, 'oldest'), 'storeName')).toBe('A Store,B Store,C Store');
    expect(pick(sortSellerApplications(applications, 'name_desc'), 'storeName')).toBe('C Store,B Store,A Store');
    expect(pick(filterSellerApplications(applications, { query: 'example', bounds: noBounds }), 'name')).toBe('Ann');
  });
});
