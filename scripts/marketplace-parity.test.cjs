const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadPreferences(initial = null) {
  let saved = initial;
  const storage = { getItem: async () => saved, setItem: async (_key, value) => { saved = value; } };
  const filename = path.resolve(__dirname, '../lib/services/MarketplacePreferenceService.ts');
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  vm.runInThisContext(`(function(require,module,exports){${source}\n})`, { filename })((specifier) => {
    if (specifier === '@react-native-async-storage/async-storage') return { default: storage, __esModule: true };
    throw new Error(`Unexpected dependency ${specifier}`);
  }, module, module.exports);
  return module.exports.marketplacePreferenceService;
}

// Favorites moved off the device to the member's Saved list (users/{uid}/saved, commit 2082efe);
// the device store now only hands its legacy favorites over once and keeps recent views.
test('market recent views persist and legacy device favorites are handed over exactly once', async () => {
  const empty = loadPreferences();
  assert.deepEqual(await empty.read(), { favoriteIds: [], recentIds: [] });
  assert.deepEqual(await empty.takeDeviceFavorites(), []);
  await empty.recordViewed('product_two');
  await empty.recordViewed('product_one');
  await empty.recordViewed('product_two');
  assert.deepEqual(await empty.read(), { favoriteIds: [], recentIds: ['product_two', 'product_one'] });

  const legacy = loadPreferences(JSON.stringify({ favoriteIds: ['product_one', 'bad id!', 'product_two'], recentIds: ['product_three'] }));
  assert.deepEqual(await legacy.takeDeviceFavorites(), ['product_one', 'product_two']);
  assert.deepEqual(await legacy.read(), { favoriteIds: [], recentIds: ['product_three'] });
  assert.deepEqual(await legacy.takeDeviceFavorites(), []);
});

// E-Hub got its own ehubProducts catalog and product pages (commit bb7444c) instead of routing into Market.
test('E-Hub is a distinct real-data storefront that opens its own product pages', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../components/ehub/EHubScreen.tsx'), 'utf8');
  assert.match(source, /import \{ useEHubCatalog[^}]*\} from '@\/lib\/hooks\/useEHub'/);
  assert.match(source, /useEHubCatalog\(\)/);
  assert.match(source, /router\.push\(`\/ehub\/products\/\$\{encodeURIComponent\(productId\)\}`/);
  assert.doesNotMatch(source, /useMarketplaceCatalog|\/market\?product=/);
  assert.doesNotMatch(source, /MarketplaceScreen entryPoint="ehub"/);
  assert.doesNotMatch(source, /PRODUCTS|FREELANCERS|HERO_DEALS/);
});

test('market screen exposes the web discovery controls and honest payment state', () => {
  const read = (relative) => fs.readFileSync(path.resolve(__dirname, '..', relative), 'utf8');
  const market = read('components/market/MarketplaceScreen.tsx');
  const filters = read('components/market/filters/ProductFilter.tsx');
  const detail = read('components/market/details/ProductDetailsScreen.tsx');
  assert.match(market, /Recently viewed/);
  assert.match(market, /Payments are unavailable/);
  for (const label of ['Filter and sort', 'Favorites only', 'Delivery available', 'Pickup available', 'Verified shops', 'Maximum price ($)', 'Apply price']) assert.ok(filters.includes(label), label);
  for (const label of ['Add to Cart', 'Buy Now', 'Final Sale', 'Report listing']) assert.ok(detail.includes(label), label);
  assert.doesNotMatch(market, /order (was|has been) placed|payment successful/i);
});

test('market catalog reads only published listings and variants', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../lib/services/MarketplaceService.ts'), 'utf8');
  assert.match(source, /const status = typeof value\.status === 'string' \? value\.status : 'approved'/);
  assert.match(source, /status === 'approved' \|\| status === 'active'/);
  assert.match(source, /where\('publicationState', '==', 'published'\)/);
  // The unfiltered variants fallback is refused by the rules for members and failed whole catalog batches.
  assert.doesNotMatch(source, /publishedVariantsSnapshot\.empty/);
  assert.match(source, /MARKET_BASE_VARIANT_ID/);
});
