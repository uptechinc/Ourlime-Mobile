---
name: app-updates
description: Updates are optional; people keep using Ourlime and can pick Later. Only a critical update may block. Read before releasing an update, raising minimumVersion, marking an OTA critical, or changing the update sheet, the blocking screen or AppUpdateService.
---

# App Updates: Optional Unless Critical

## The rule

1. **Every update is optional.** People can pick **Later**, close the sheet and keep using Ourlime. This covers quick updates (OTA), Google Play releases and App Store releases.
2. **Only a critical update may block**, and it must tell people why in plain words.
3. **Never block someone who has nothing to install.** Apple's review can take days longer than Google's, so a version that is on Play may not be on the App Store.
4. **Old versions keep working.** Blocking is not a way to avoid supporting them. Keep stored data, rules and API answers compatible with installed versions.

## What counts as critical

Mark an update critical only if going on with the old version would:

- lose, damage or expose people's data
- leave a security hole open
- break sign-in or the whole app, with no way to keep the old version working on the server

New features, design changes, ordinary bug fixes, "most people should have this" and a tidier database are **not** critical. When unsure, it is optional. The owner decides: ask before you block anyone.

## How to publish

| Update | Optional (the normal case) | Critical |
|---|---|---|
| Quick update (OTA) | `bun run ota:publish -- --message "…"` | add `--critical "Why it can't wait"` |
| Play / App Store release | the steps in the `app-release` skill | the same steps, and once **both** stores have the version: `node scripts/set-critical-update.cjs --minimum-version 1.4.0 --reason "Why people must update"` |

- Run either with `--dry-run` first.
- `set-critical-update.cjs` refuses a version that Play or the App Store doesn't have. Never get round that by editing `siteConfig/mobileApp.minimumVersion` in the console.
- To let people pick Later again after a critical quick update: `node scripts/set-critical-update.cjs --clear-ota`.
- App copies that haven't had the quick update of 2 January 2027 (`1.3.5-ota-2027-01-02`) still show every quick update without Later. That update is the last one they can't put off.
- A later ordinary quick update doesn't cancel a critical one: phones that missed it still have to update.

## How the app behaves

- **Optional:** the sheet shows once, with **Later**. Later is remembered for 24 hours for that update only; a newer update asks again. Settings → App → Check for updates always works.
- **Hidden while downloading:** nothing restarts. The update is applied the next time Ourlime opens.
- **Critical quick update:** the sheet says "Important update", shows the reason and has no Later. If the download fails, the sheet can be closed, and it asks again at the next check.
- **Critical store release:** `AppUpdateRequiredModal` covers the app.
- **iPhone:** the app reads Apple's public listing and offers, or requires, only a version that is really there.
- Nothing interrupts a call or an upload with the sheet.
- If the settings can't be read, the app runs normally.

## Where it lives

| What | File |
|---|---|
| When a quick update blocks | `lib/services/AppUpdatePolicy.ts` |
| When a store release is offered or required | `AppVersionService.evaluate` |
| The flow, "Later" and prompts | `lib/services/AppUpdateService.ts` |
| Screens | `components/ui/AppUpdateSheet.tsx`, `AppUpdatePanel.tsx`, `AppUpdateRequiredModal.tsx` |
| Settings read live | `siteConfig/mobileApp`: `minimumVersion`, `updateMessage`, `criticalOta` |

After a change here, run `bun test lib/services/AppUpdate lib/services/AppVersion`. Keep the tests that say an ordinary update never blocks.
