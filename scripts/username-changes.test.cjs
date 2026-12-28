const { beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

/** Accepts any use: modules a test does not care about. */
const anything = () => new Proxy(function stub() {}, {
  get: (_target, key) => (key === 'then' || key === Symbol.toPrimitive ? undefined : anything()),
  apply: () => anything(),
  construct: () => anything(),
});

function load(relativePath, dependencies) {
  const filename = path.resolve(__dirname, '..', relativePath);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: filename,
  }).outputText;
  const module = { exports: {} };
  vm.runInThisContext(`(function(require, module, exports) { ${source}\n})`, { filename })(
    (specifier) => dependencies[specifier] ?? anything(), module, module.exports,
  );
  return module.exports;
}

let users;
let writes;
let requests;
let answer;

class ApiServiceError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}
const snapshot = (id) => ({ id, exists: () => id in users, data: () => users[id] });
const firestore = {
  ...Object.fromEntries(['deleteField', 'arrayRemove', 'arrayUnion', 'increment', 'orderBy', 'startAfter', 'onSnapshot'].map((name) => [name, () => name])),
  doc: (_db, ...segments) => ({ path: segments.join('/') }),
  collection: (_db, name) => ({ name }),
  where: (field, _operator, value) => ({ field, value }),
  limit: (count) => ({ count }),
  query: (source, ...parts) => ({ source, parts }),
  serverTimestamp: () => 'now',
  getDoc: async ({ path: documentPath }) => snapshot(documentPath.replace(/^users\//, '')),
  getDocs: async ({ source, parts }) => {
    assert.equal(source.name, 'users', 'only profiles are searched');
    const filter = parts.find((part) => part.field);
    const docs = Object.keys(users).filter((id) => users[id][filter.field] === filter.value)
      .slice(0, parts.find((part) => part.count).count).map(snapshot);
    return { docs, empty: docs.length === 0, size: docs.length };
  },
  updateDoc: async (reference, data) => { writes.push({ path: reference.path, data }); },
  setDoc: async (reference, data) => { writes.push({ path: reference.path, data }); },
  writeBatch: () => {
    const pending = [];
    return {
      set: (reference, data) => pending.push({ path: reference.path, data }),
      update: (reference, data) => pending.push({ path: reference.path, data }),
      commit: async () => { writes.push(...pending); },
    };
  },
};
const firebaseConfig = { db: {}, auth: { currentUser: { uid: 'ron1' } } };
const usernames = load('lib/services/UsernameService.ts', {
  'firebase/firestore': firestore,
  '@/lib/firebaseConfig': firebaseConfig,
  '@/lib/services/ApiService': { ApiServiceError, apiService: { request: async (route, options) => { requests.push({ route, options }); return answer(options.body.userName); } } },
});
const { UsernameError, USERNAME_TAKEN_MESSAGE, usernameService } = usernames;

let started;
const { authService } = load('lib/services/AuthService.ts', {
  'firebase/firestore': firestore,
  'firebase/auth': { signInWithCustomToken: async () => ({ user: { uid: 'new1', email: 'new@example.com', getIdToken: async () => 'token' } }), signOut: async () => {} },
  'react-native': { Platform: { OS: 'android' } },
  '@/lib/firebaseConfig': firebaseConfig,
  '@/lib/services/UsernameService': usernames,
  './UsernameService': usernames,
  './AppServerService': appServer(),
  '@/lib/services/AppServerService': appServer(),
});
function appServer() {
  return {
    AppServerError: class extends Error {},
    appServerService: { call: async (name, body) => { if (name === 'startRegistration') { started = body; return { userId: 'new1', customToken: 'token' }; } return {}; } },
  };
}
const { SettingsService } = load('lib/profile/settings/SettingsService.ts', {
  'firebase/firestore': firestore,
  '@/lib/firebaseConfig': firebaseConfig,
  '@/lib/services/UsernameService': usernames,
});

const profile = (userName) => ({ firstName: 'Ron', lastName: 'Test', userName, bio: 'Hi', location: '', profilePicture: null });
const settings = (userName) => ({ firstName: 'Ron', lastName: 'Test', userName, bio: 'Hi' });

beforeEach(() => {
  users = {
    ron1: { userName: 'Ron', userNameLower: 'ron' },
    amy1: { userName: 'Amy', userNameLower: 'amy' },
  };
  writes = [];
  requests = [];
  started = undefined;
  answer = (userName) => ({ success: true, userName });
});

test('a name is cleaned the same way however the "@" and spaces are typed', () => {
  assert.deepEqual(['@Ron', ' @Ron ', 'Ron', '@ Ron', '@'].map((name) => usernameService.clean(name)), ['Ron', 'Ron', 'Ron', 'Ron', '']);
});

test('sign-up sends and saves the name without a leading "@"', async () => {
  await authService.register({
    firstName: 'New', lastName: 'Member', userName: ' @NewOne ', email: 'new@example.com', password: 'secret-pass', accountType: 'regular',
    policyAcknowledgements: { terms: true, privacy: true, childSafety: true },
  });
  assert.equal(started.userName, 'NewOne');
  const saved = writes.filter(({ path: documentPath, data }) => documentPath === 'users/new1' && 'userName' in data);
  assert.ok(saved.length > 0);
  for (const { data } of saved) assert.deepEqual([data.userName, data.userNameLower], ['NewOne', 'newone']);
});

test('Edit Profile refuses an empty username and saves nothing', async () => {
  for (const name of ['', '   ', '@']) {
    await assert.rejects(authService.updateUserProfile('ron1', profile(name)), (error) => error instanceof UsernameError && error.message === 'Username is required.');
  }
  assert.deepEqual([writes, requests], [[], []]);
});

test('Edit Profile returns the name as saved and never writes it itself', async () => {
  assert.equal(await authService.updateUserProfile('ron1', profile('@Ronnie')), 'Ronnie');
  assert.deepEqual(requests.map(({ route, options }) => [route, options.method, options.body]), [['/api/profile/username', 'PUT', { userName: 'Ronnie' }]]);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].data.bio, 'Hi');
  assert.ok(!('userName' in writes[0].data));
});

test('an unchanged name is saved without asking the website, also for a member without one', async () => {
  assert.equal(await authService.updateUserProfile('ron1', profile(' Ron ')), 'Ron');
  users.ron1.userName = '';
  assert.equal(await authService.updateUserProfile('ron1', profile('')), '');
  assert.deepEqual([requests.length, writes.length], [0, 2]);
});

test('a rename made elsewhere survives a save that did not touch the username', async () => {
  users.ron1.userName = 'Ronnie';
  const { userName: _notEdited, ...rest } = profile('Ron');
  assert.equal(await authService.updateUserProfile('ron1', rest), 'Ronnie');
  assert.deepEqual(requests, []);
  const read = (file) => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
  assert.match(read('components/profile/EditProfileModal.tsx'), /userName\.trim\(\) === \(profile\.userName \|\| ''\)\.trim\(\) \? \{\} : \{ userName \}/);
  assert.match(read('app/settings/index.tsx'), /patchOwnProfile\(userId, \{ \.\.\.savedNames/);
});

test('Settings saves nothing when the name is empty or taken, and says why', async () => {
  const service = SettingsService.getInstance();
  await assert.rejects(service.updateMobileSettings('ron1', settings('')), { message: 'Username is required.' });
  answer = () => { throw new ApiServiceError('Conflict', 409); };
  await assert.rejects(service.updateMobileSettings('ron1', settings('Amy')), (error) => error instanceof UsernameError && error.message === USERNAME_TAKEN_MESSAGE);
  assert.deepEqual(writes, []);
  answer = (userName) => ({ success: true, userName });
  assert.equal(await service.updateMobileSettings('ron1', settings('@ron')), 'ron');
  assert.ok(writes.length > 0 && writes.every(({ data }) => !('userName' in data)));
});

test('members see why a name is refused, but not raw connection errors', async () => {
  answer = () => { throw new ApiServiceError('Username must be 3 to 50 characters.', 400); };
  await assert.rejects(usernameService.claim('ron1', 'ab'), { message: 'Username must be 3 to 50 characters.' });
  for (const failure of [new ApiServiceError('The Ourlime API did not respond at https://ourlime.com.', 408), new ApiServiceError('The Ourlime API is temporarily unavailable at https://ourlime.com.', 503), new TypeError('Network request failed')]) {
    answer = () => { throw failure; };
    await assert.rejects(usernameService.claim('ron1', 'Ronnie'), { message: 'Couldn\'t change the username. Check your connection and try again.' });
  }
  await assert.rejects(usernameService.claim('amy1', 'Ronnie'), { message: 'Sign in again to change your username.' });
});

test('a mention finds the exact name first, then the only other spelling, and never guesses between two', async () => {
  users.ron2 = { userName: 'ron', userNameLower: 'ron' };
  assert.equal(await usernameService.findUserId('@ron'), 'ron2');
  assert.equal(await usernameService.findUserId('Ron'), 'ron1');
  assert.equal(await usernameService.findUserId('RON'), null);
  assert.equal(await usernameService.findUserId('AMY'), 'amy1');
  assert.equal(await usernameService.findUserId('nobody'), null);
});

test('the app no longer uses the usernames collection', () => {
  const root = path.resolve(__dirname, '..');
  const files = ['app', 'components', 'lib', 'mobile'].flatMap((folder) => fs.readdirSync(path.join(root, folder), { recursive: true })
    .map((file) => path.join(root, folder, file)).filter((file) => /\.tsx?$/.test(file)));
  const uses = files.filter((file) => /(collection|doc)\([^)]*['"`]usernames(['"`/])/.test(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(uses, []);
});
