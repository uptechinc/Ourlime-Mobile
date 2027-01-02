#!/usr/bin/env node
/* global __dirname, AbortSignal */
/*
 * Updates are optional. This is the one way to make a store release required, for the rare case where older builds must
 * not go on (.agents/skills/app-updates/SKILL.md says when). It writes siteConfig/mobileApp only.
 *
 *   node scripts/set-critical-update.cjs --minimum-version 1.4.0 --reason "Why people must update"
 *   node scripts/set-critical-update.cjs --clear-ota      people on an older quick update can pick Later again
 *   add --dry-run to print what would change without writing
 *
 * It refuses a minimum that Google Play or the App Store doesn't have yet: those people would be locked out with
 * nothing to install. For a quick update, use scripts/publish-ota.cjs --critical.
 */
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const APP_STORE_LOOKUP_URL = 'https://itunes.apple.com/lookup?id=6842477470';
const IOS_STORE_URL = 'itms-apps://apps.apple.com/app/id6842477470';
const VERSION_PATTERN = /^\d+(\.\d+){0,3}$/;

function compareVersions(left, right) {
  const leftParts = left.split('.').map(Number);
  const rightParts = right.split('.').map(Number);
  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index++) {
    const difference = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** Why this minimum can't be set; empty when it can. */
function findProblems({ minimumVersion, reason, playVersion, appStoreVersion }) {
  const problems = [];
  if (!VERSION_PATTERN.test(minimumVersion || '')) return ['--minimum-version must look like 1.4.0.'];
  const length = (reason || '').trim().length;
  if (length < 10 || length > 240) problems.push('--reason is what people read on the update screen. Write 10 to 240 characters.');
  for (const [store, version] of [['Google Play', playVersion], ['The App Store', appStoreVersion]]) {
    if (!VERSION_PATTERN.test(version || '')) problems.push(`${store}'s version could not be read, so nobody can say if ${minimumVersion} is there.`);
    else if (compareVersions(minimumVersion, version) > 0) problems.push(`${store} has ${version}, not ${minimumVersion}. Those people would be locked out with nothing to install.`);
  }
  return problems;
}

function fail(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function readArguments(argv) {
  const valueOf = (name) => {
    const index = argv.indexOf(name);
    return index >= 0 && argv[index + 1] && !argv[index + 1].startsWith('--') ? argv[index + 1] : null;
  };
  return { minimumVersion: valueOf('--minimum-version'), reason: valueOf('--reason'), isClearingOta: argv.includes('--clear-ota'), isDryRun: argv.includes('--dry-run') };
}

async function readAppStoreVersion() {
  const response = await fetch(`${APP_STORE_LOOKUP_URL}&t=${Date.now()}`, { signal: AbortSignal.timeout(15000) });
  const listing = await response.json();
  return listing.results && listing.results[0] ? listing.results[0].version : null;
}

async function main() {
  const { minimumVersion, reason, isClearingOta, isDryRun } = readArguments(process.argv.slice(2));
  if (isClearingOta === Boolean(minimumVersion)) fail('Pass either --minimum-version <x.y.z> --reason "…", or --clear-ota.');
  if (!require('./admin-credentials.cjs').useAdminCredentials()) fail('The admin key was not found (see scripts/admin-credentials.cjs).');

  const load = (id) => require(require.resolve(id, { paths: [projectRoot, path.join(projectRoot, '..', 'functions')] }));
  const { applicationDefault, initializeApp } = load('firebase-admin/app');
  const { FieldValue, getFirestore } = load('firebase-admin/firestore');
  const { project_info: project } = require('../google-services.json');
  initializeApp({ credential: applicationDefault(), projectId: project.project_id });
  const reference = getFirestore().doc('siteConfig/mobileApp');
  const current = (await reference.get()).data() || {};

  let changes;
  if (isClearingOta) {
    console.log(`criticalOta: ${JSON.stringify(current.criticalOta) || '(none)'} → (none)`);
    changes = { criticalOta: FieldValue.delete() };
  } else {
    // siteConfig names a Play release only once the public listing shows it (functions PlayReleaseAnnouncer).
    const problems = findProblems({ minimumVersion, reason, playVersion: current.latestVersion, appStoreVersion: await readAppStoreVersion() });
    if (problems.length) fail(problems.join('\n  '));
    console.log(`minimumVersion: ${current.minimumVersion || '(none)'} → ${minimumVersion}`);
    console.log(`updateMessage:  ${current.updateMessage || '(none)'} → ${reason.trim()}`);
    console.log(`Everyone on a version older than ${minimumVersion} is blocked until they update.`);
    changes = { minimumVersion, updateMessage: reason.trim() };
    // Older iPhone builds open this link from the blocking screen and have no App Store link of their own.
    if (!current.iosStoreUrl) {
      console.log(`iosStoreUrl:    (none) → ${IOS_STORE_URL}`);
      changes.iosStoreUrl = IOS_STORE_URL;
    }
  }
  if (isDryRun) {
    console.log('\n(dry run) Nothing was written.');
    return;
  }
  await reference.update(changes);
  console.log('\n✔ Saved. Open apps follow it within seconds.');
}

module.exports = { compareVersions, findProblems };

if (require.main === module) main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
