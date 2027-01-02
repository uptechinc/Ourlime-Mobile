// Keeps the app's eHub discovery helpers, types and requests in step with the website.
// Run: node --test scripts/ehub-discovery-parity.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const mobileRoot = path.resolve(__dirname, '..');
// The app lives inside the website repository; without it the cross-repository checks are skipped.
const webRoot = path.resolve(mobileRoot, '..');
const hasWeb = fs.existsSync(path.join(webRoot, 'shared', 'ehubAppointmentDiscovery.ts'));
const skipWithoutWeb = hasWeb ? {} : { skip: 'The website repository is not next to the app.' };

const read = (root, relative) => fs.readFileSync(path.join(root, relative), 'utf8').replace(/\r\n/g, '\n');

function load(filename, stubs = {}) {
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  vm.runInThisContext(`(function(require,module,exports){${source}\n})`, { filename })((specifier) => {
    if (specifier in stubs) return stubs[specifier];
    throw new Error(`Unexpected dependency ${specifier}`);
  }, module, module.exports);
  return module.exports;
}

/** The fields of `export type Name = { ... };`, without comments or layout, in declaration order. */
function typeFields(source, name) {
  const start = source.indexOf(`export type ${name} = `);
  assert.ok(start >= 0, `missing type ${name}`);
  const open = source.indexOf('{', start);
  let depth = 0;
  let end = open;
  for (; end < source.length; end += 1) {
    if (source[end] === '{') depth += 1;
    if (source[end] === '}') { depth -= 1; if (depth === 0) break; }
  }
  const prefix = source.slice(start, open).replace(/\s+/g, ' ').trim();
  const body = source.slice(open + 1, end).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  return { prefix, fields: body.split(/[;\n]/).map((field) => field.replace(/\s+/g, ' ').trim()).filter(Boolean) };
}

test('appointment discovery and Shop filter helpers are the website copies', skipWithoutWeb, () => {
  for (const [web, mobile] of [
    ['shared/ehubAppointmentDiscovery.ts', 'lib/utils/ehubAppointmentDiscovery.ts'],
    ['shared/ehubCatalogFilters.ts', 'lib/utils/ehubCatalogFilters.ts'],
    ['shared/ehubServiceTaxonomy.ts', 'lib/utils/ehubServiceTaxonomy.ts'],
    ['shared/ehubServiceAreas.ts', 'lib/utils/ehubServiceAreas.ts'],
  ]) {
    assert.equal(read(mobileRoot, mobile).trimEnd(), read(webRoot, web).trimEnd(), `${mobile} differs from the website's ${web}`);
  }
});

test('the app copy accepts the same dates and half-hour start times', () => {
  const helpers = load(path.join(mobileRoot, 'lib/utils/ehubAppointmentDiscovery.ts'));
  assert.equal(helpers.EHUB_ADVERTISED_START_TIMES.length, 48);
  assert.equal(helpers.readEHubAdvertisedStartSlot('00:00'), 0);
  assert.equal(helpers.readEHubAdvertisedStartSlot('23:30'), 47);
  for (const value of ['24:00', '9:00', '09:15', '']) assert.equal(helpers.readEHubAdvertisedStartSlot(value), null);
  const now = Date.parse('2026-03-01T01:00:00Z');
  assert.deepEqual(helpers.getEHubAppointmentDateRange(now), { min: '2026-02-28', max: '2026-05-29' });
  assert.equal(helpers.readEHubAppointmentDate('2026-02-30', now), null);
  assert.equal(helpers.readEHubAppointmentDate('2026-02-28', now), '2026-02-28');
});

test('provider directory types match the website', skipWithoutWeb, () => {
  const web = read(webRoot, 'lib/types/ehubDiscovery.ts');
  const mobile = read(mobileRoot, 'lib/types/ehubDiscovery.ts');
  for (const name of ['EHubProvider', 'EHubProviderPage', 'EHubProviderProduct', 'EHubProviderDetail', 'EHubOrderRequestItem', 'EHubOrderRequestCourier', 'EHubSponsorshipDisclosure', 'EHubPublicSellerCategory']) {
    assert.deepEqual(typeFields(mobile, name), typeFields(web, name), `${name} differs`);
  }
  assert.match(mobile, /export type EHubProviderKind = 'business' \| 'professional';/);
  assert.match(mobile, /export type EHubProviderFilters = \{[^}]*appointmentDate\?: string; appointmentTime\?: string \}/);
});

// Without a database the saved copies are simply absent.
const localCache = { LocalCacheService: { getInstance: () => ({ read: async () => null, write: async () => undefined, remove: async () => undefined, prune: async () => undefined }) } };

function loadService(calls) {
  const appServer = {
    appServerService: { call: async (name, payload) => { calls.push({ name, payload }); return { status: 200, body: { status: 'success', data: { providers: [], nextCursor: null, limited: false } } }; } },
    AppServerError: class AppServerError extends Error {},
  };
  const storage = { default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined }, __esModule: true };
  return load(path.join(mobileRoot, 'lib/services/EHubService.ts'), { './AppServerService': appServer, './LocalCacheService': localCache, '@react-native-async-storage/async-storage': storage }).eHubService;
}

const params = (query) => Object.fromEntries(new URLSearchParams(query));

test('the app asks for provider pages the way the website does', async () => {
  const calls = [];
  const service = loadService(calls);
  await service.getProviderPage({ search: ' tiles ', category: 'Repairs', location: 'Arima', kind: 'professional', minimumRating: 4, appointmentDate: '2026-12-02', appointmentTime: '09:30', weekday: 3 });
  await service.getProviderPage({ appointmentDate: '2026-12-02', appointmentTime: '09:30' }, 'store-40');
  await service.getProviderPage({ appointmentTime: '09:30', weekday: 2 }, 'store-80');
  await service.getProviderPage({});
  assert.ok(calls.every(({ name, payload }) => name === 'ehubApi' && payload.method === 'GET' && payload.path === '/api/ehub/providers'));
  // A date takes the place of the weekday, and a start time is only sent with a date.
  assert.deepEqual(params(calls[0].payload.query), { search: 'tiles', category: 'Repairs', location: 'Arima', kind: 'professional', minimumRating: '4', appointmentDate: '2026-12-02', appointmentTime: '09:30', paged: '1' });
  assert.deepEqual(params(calls[1].payload.query), { appointmentDate: '2026-12-02', appointmentTime: '09:30', paged: '1', cursor: 'store-40' });
  assert.deepEqual(params(calls[2].payload.query), { weekday: '2', paged: '1', cursor: 'store-80' });
  assert.deepEqual(params(calls[3].payload.query), { paged: '1' });
});

test('older servers that answer with a plain array still give the app a page', async () => {
  const appServer = { appServerService: { call: async () => ({ status: 200, body: { status: 'success', data: [{ id: 'legacy' }] } }) }, AppServerError: class extends Error {} };
  const storage = { default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined }, __esModule: true };
  const legacy = load(path.join(mobileRoot, 'lib/services/EHubService.ts'), { './AppServerService': appServer, './LocalCacheService': localCache, '@react-native-async-storage/async-storage': storage }).eHubService;
  assert.deepEqual(await legacy.getProviderPage({}), { providers: [{ id: 'legacy' }], nextCursor: null, limited: false });
});

test('the website builds the same provider query and both clients keep filters when loading more', skipWithoutWeb, () => {
  const web = read(webRoot, 'components/ehub/EHubProviderDiscovery.tsx');
  assert.match(web, /parameters\.set\("paged", "1"\)/);
  assert.match(web, /if \(cursor\) parameters\.set\("cursor", cursor\)/);
  assert.match(web, /if \(appointmentDate\) \{\s*parameters\.set\("appointmentDate", appointmentDate\);\s*if \(appointmentTime\) parameters\.set\("appointmentTime", appointmentTime\);\s*\} else if \(weekday\) parameters\.set\("weekday", weekday\);/);
  assert.match(web, /readProviderPage\(filterQuery, request\.signal, page\.nextCursor\)/);
  const hook = read(mobileRoot, 'lib/hooks/useEHub.ts');
  assert.match(hook, /eHubService\.getProviderPage\(activeFilters, page\.nextCursor\)/);
  // A continuation for older filters is dropped instead of being merged into the new results.
  assert.match(hook, /continuation && continuation\.firstPage === firstPage \? continuation\.page : firstPage/);
  assert.match(hook, /if \(pending\.current !== request\) return;/);
});

test('the app sends service type and area only when given, and asks for approved categories like the website', async () => {
  const calls = [];
  const service = loadService(calls);
  await service.getProviderPage({ serviceCategory: 'home.plumbing', area: 'arima', kind: 'professional' });
  assert.deepEqual(params(calls[0].payload.query), { serviceCategory: 'home.plumbing', area: 'arima', kind: 'professional', paged: '1' });
  await service.getApprovedSellerCategories('discover');
  assert.equal(calls[1].payload.path, '/api/ehub/categories');
  assert.equal(calls[1].payload.query, 'scope=discover');
});

test('the app copies of the taxonomy and areas match free text conservatively', () => {
  const taxonomy = load(path.join(mobileRoot, 'lib/utils/ehubServiceTaxonomy.ts'));
  const areas = load(path.join(mobileRoot, 'lib/utils/ehubServiceAreas.ts'));
  assert.equal(taxonomy.matchEHubServiceCategoryId('Plumber'), 'home.plumbing');
  assert.equal(taxonomy.matchEHubServiceCategoryId('Emergency plumbing in Arima'), null);
  assert.deepEqual(areas.matchEHubServiceAreaKeys(['Couva', 'Somewhere']), ['couva-tabaquite-talparo']);
  assert.equal(areas.EHUB_SERVICE_AREAS.length, 15);
});

test('both Discover screens send taxonomy and area filters only behind the flag and show sponsored entries in their own row', skipWithoutWeb, () => {
  const web = read(webRoot, 'components/ehub/EHubProviderDiscovery.tsx');
  assert.match(web, /if \(usesProjections\) \{\s*if \(serviceCategory\) parameters\.set\("serviceCategory", serviceCategory\);\s*if \(area\) parameters\.set\("area", area\);\s*\} else if \(location !== "All locations"\)/);
  assert.match(web, /features\.sponsoredDisclosures \? \(page\?\.sponsored \?\? \[\]\)/);
  const app = read(mobileRoot, 'components/ehub/EHubDiscoverScreen.tsx');
  assert.match(app, /serviceCategory: usesProjections && serviceCategory \? serviceCategory : undefined/);
  assert.match(app, /features\.sponsoredDisclosures \? providers\.sponsored\.filter/);
});
