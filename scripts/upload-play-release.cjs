#!/usr/bin/env node
/*
 * Uploads a production .aab to Google Play (com.ourlime.mobile) and rolls it out on a track, through the Play
 * Developer Publishing API (docs/app-updates/RELEASING.md). Replaces dragging the bundle into Play Console.
 *
 *   node scripts/upload-play-release.cjs --validate     Upload and check the release, then discard it (nothing goes live)
 *   node scripts/upload-play-release.cjs                Upload, set it on the production track and send it for review
 *
 * Options:
 *   --aab <path>        Default: Ourlime-<version>-vc<versionCode>.aab in the repo root, from app.json.
 *   --track <name>      Default: production.
 *   --fraction <0-1>    Staged rollout share; default: full rollout.
 *   --notes "text"      Play "What's new" text (max 500 characters). Default: this build's notes in lib/releaseHistory.json.
 *   --validate          Validate the edit and delete it instead of committing.
 *
 * Needs the admin service-account key (scripts/admin-credentials.cjs finds it). That account has release rights for
 * Ourlime only in Play Console → Users and permissions. Never commit the key.
 */
const fs = require('fs');
const path = require('path');

require('./admin-credentials.cjs').useAdminCredentials();
const { GoogleAuth } = require(path.resolve(__dirname, '..', '..', 'functions', 'node_modules', 'google-auth-library'));

const PACKAGE_NAME = 'com.ourlime.mobile';
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}`;
const UPLOAD_API = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PACKAGE_NAME}`;
const NOTES_LIMIT = 500;
const root = path.resolve(__dirname, '..');

function fail(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function readArguments(argv) {
  const options = { aab: null, track: 'production', fraction: null, notes: null, validate: false };
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    const next = () => {
      const value = argv[++index];
      if (value === undefined) fail(`${argument} needs a value.`);
      return value;
    };
    if (argument === '--aab') options.aab = path.resolve(next());
    else if (argument === '--track') options.track = next();
    else if (argument === '--fraction') options.fraction = Number(next());
    else if (argument === '--notes') options.notes = next();
    else if (argument === '--validate') options.validate = true;
    else fail(`Unknown option ${argument}`);
  }
  if (options.fraction !== null && !(options.fraction > 0 && options.fraction < 1)) fail('--fraction must be between 0 and 1.');
  return options;
}

function appVersion() {
  const expo = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
  return { version: expo.version, versionCode: expo.android.versionCode };
}

function defaultNotes(version, versionCode) {
  const { releases } = JSON.parse(fs.readFileSync(path.join(root, 'lib', 'releaseHistory.json'), 'utf8'));
  const release = releases.find((entry) => entry.kind === 'app' && entry.version === version && entry.versionCode === versionCode);
  if (!release) fail(`lib/releaseHistory.json has no app release ${version} (${versionCode}).`);
  const lines = [];
  for (const note of release.notes) {
    const candidate = [...lines, `• ${note}`].join('\n');
    if (candidate.length > NOTES_LIMIT) break;
    lines.push(`• ${note}`);
  }
  return lines.join('\n');
}

async function main() {
  const options = readArguments(process.argv.slice(2));
  const { version, versionCode } = appVersion();
  const aab = options.aab ?? path.join(root, `Ourlime-${version}-vc${versionCode}.aab`);
  if (!fs.existsSync(aab)) fail(`${aab} not found. Build it with npm run build:local.`);
  const notes = options.notes ?? defaultNotes(version, versionCode);
  if (notes.length > NOTES_LIMIT) fail(`Release notes are ${notes.length} characters; Play allows ${NOTES_LIMIT}.`);

  const client = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/androidpublisher'] }).getClient();
  const token = (await client.getAccessToken()).token;
  const call = async (url, init = {}) => {
    const response = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
    const text = await response.text();
    if (!response.ok) fail(`${init.method ?? 'GET'} ${url.replace(API, '').replace(UPLOAD_API, '')} → ${response.status}: ${text.slice(0, 400)}`);
    return { response, body: text ? JSON.parse(text) : null };
  };

  console.log(`Ourlime ${version} (${versionCode}) → ${options.track}${options.validate ? ' [validate only]' : ''}`);
  const edit = (await call(`${API}/edits`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).body;
  const language = (await call(`${API}/edits/${edit.id}/details`)).body.defaultLanguage || 'en-US';

  const size = fs.statSync(aab).size;
  console.log(`Uploading ${path.basename(aab)} (${(size / 1048576).toFixed(0)} MB)…`);
  const start = await call(`${UPLOAD_API}/edits/${edit.id}/bundles?uploadType=resumable`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': 'application/octet-stream', 'X-Upload-Content-Length': String(size) },
    body: '{}',
  });
  const session = start.response.headers.get('location');
  if (!session) fail('Play did not return an upload session.');
  const uploaded = (await call(session, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: fs.readFileSync(aab) })).body;
  if (Number(uploaded.versionCode) !== versionCode) fail(`Play read versionCode ${uploaded.versionCode}, app.json says ${versionCode}.`);
  console.log(`Uploaded versionCode ${uploaded.versionCode} (sha256 ${uploaded.sha256.slice(0, 12)}…).`);

  const release = { name: `${versionCode} (${version})`, versionCodes: [String(versionCode)], releaseNotes: [{ language, text: notes }] };
  if (options.fraction) Object.assign(release, { status: 'inProgress', userFraction: options.fraction });
  else release.status = 'completed';
  await call(`${API}/edits/${edit.id}/tracks/${options.track}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ track: options.track, releases: [release] }),
  });

  if (options.validate) {
    await call(`${API}/edits/${edit.id}:validate`, { method: 'POST' });
    await call(`${API}/edits/${edit.id}`, { method: 'DELETE' });
    console.log('✓ Valid. The edit was discarded; nothing was released.');
    return;
  }
  await call(`${API}/edits/${edit.id}:commit`, { method: 'POST' });
  console.log(`✓ ${version} (${versionCode}) committed to ${options.track}. Play reviews it, then rolls it out.`);
  if (options.track === 'production') await recordPendingRelease(version, versionCode);
}

/**
 * siteConfig/playRelease: the functions' announcePlayRelease checks the public listing every 30 minutes and, once Play
 * shows this version, announces it to installed apps (the same fields `bun notify` writes, then the push).
 */
async function recordPendingRelease(version, versionCode) {
  const { releases } = JSON.parse(fs.readFileSync(path.join(root, 'lib', 'releaseHistory.json'), 'utf8'));
  const release = releases.find((entry) => entry.kind === 'app' && entry.version === version && entry.versionCode === versionCode);
  const functionsModules = path.resolve(__dirname, '..', '..', 'functions', 'node_modules');
  const { initializeApp, applicationDefault } = require(require.resolve('firebase-admin/app', { paths: [functionsModules] }));
  const { getFirestore, FieldValue } = require(require.resolve('firebase-admin/firestore', { paths: [functionsModules] }));
  initializeApp({ credential: applicationDefault(), projectId: 'ourlime-919f2' });
  await getFirestore().doc('siteConfig/playRelease').set({
    version,
    versionCode,
    releaseNotes: release ? release.notes : [],
    uploadedAt: FieldValue.serverTimestamp(),
    announcedAt: FieldValue.delete(),
    alreadyAnnounced: FieldValue.delete(),
  }, { merge: true });
  console.log('  Recorded in siteConfig/playRelease: members get "Update available" automatically once Play shows it live.');
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
