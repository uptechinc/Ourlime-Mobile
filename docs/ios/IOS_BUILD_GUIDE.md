# How to build Ourlime for iOS

This guide covers building the iOS app from **Windows**, with no Mac, using Expo's cloud build service (EAS Build). Expo builds on its own Macs, signs the app with credentials kept on Expo, and returns an `.ipa` file ready for TestFlight and the App Store.

For first-time Apple setup (enrolment, App ID, push keys, universal links) see [APPLE_DEVELOPER_ENROLLMENT.md](APPLE_DEVELOPER_ENROLLMENT.md) and [../../IOS_MANUAL_SETUP.md](../../IOS_MANUAL_SETUP.md). For testing on a Mac see [MAC_TESTING_GUIDE.md](MAC_TESTING_GUIDE.md). For the store release checklist see [../../IOS_RELEASE_CHECKLIST.md](../../IOS_RELEASE_CHECKLIST.md).

## At a glance

| Item | Value |
|---|---|
| Bundle ID | `com.ourlime.app` (Android uses `com.ourlime.mobile` for the Play build) |
| Expo project | `@uptechincorporate/ourlime`, project ID `b2bd2a8c-17f8-4d08-8233-42ccb475a4e5` |
| Expo account that runs builds | `uptechinc` (an Owner of `uptechincorporate`) |
| Build profile | `production` in `eas.json` (store distribution, update channel `production`) |
| Minimum iOS | 16.4 (`expo.ios.deploymentTarget`, needed by Expo SDK 57) |
| Where versions live | `app.json`: `expo.version` (shared with Android) and `expo.ios.buildNumber` (iOS only). `eas.json` uses `"appVersionSource": "local"`, so EAS reads them from `app.json` and never bumps them itself. |
| Signing | Distribution certificate and App Store provisioning profile are already stored on Expo (remote credentials). Nothing is kept in the repo. |

## 1. Before you build

1. **Start from committed, pushed code.** EAS uploads the git working copy. Other people's unfinished files would go into the build too. If the folder has uncommitted work that isn't yours, build from a clean copy (see "Building from a clean copy" below).
2. **Check you're signed in to Expo:**
   ```powershell
   npx eas-cli@latest whoami
   ```
   It should list `uptechincorporate`. If not, run `npx eas-cli@latest login` and sign in yourself. Never put the password in a script or a file.
3. **Set the version.**
   - `expo.version` is the version users see, such as `1.3.4`. It is shared with Android, and it is also the update runtime (`runtimeVersion.policy = "appVersion"`). Only change it when you're making a new store release for both platforms.
   - `expo.ios.buildNumber` must be **higher than every build already uploaded to App Store Connect**, even ones you never released. App Store Connect refuses a repeated build number. Raise it by one for each build you plan to upload (`"2"` → `"3"`), then commit.
4. **Run the checks:**
   ```powershell
   node_modules/.bin/tsc --noEmit
   npm run verify:ios-firebase
   ```
   The second one checks that `GoogleService-Info.plist` belongs to `com.ourlime.app` and to Firebase project `ourlime-919f2`.

## 2. Start the build

```powershell
npx eas-cli@latest build --platform ios --profile production --non-interactive
```

- It uploads the project, then queues it on an Expo Mac. A build takes about 15–30 minutes.
- `--non-interactive` uses the credentials already stored on Expo. Drop it only when you need to change credentials (see section 5), because then EAS asks questions and may want an Apple sign-in.
- Add `--no-wait` to return straight away, then follow the build with:
  ```powershell
  npx eas-cli@latest build:list --platform ios --limit 5
  npx eas-cli@latest build:view <build id>
  ```
  The Expo dashboard shows the same: https://expo.dev/accounts/uptechincorporate/projects/ourlime/builds

### Check nobody else is already building

Several people build this app. Before you start, run `build:list` (above). If an iOS build is `IN_QUEUE` or `IN_PROGRESS`, wait for it rather than starting a second build from the same commit.

## 3. Send it to TestFlight

When the build says `FINISHED`:

```powershell
npx eas-cli@latest submit --platform ios --profile production --latest
```

- `ascAppId` (6842477470, the Ourlime app in App Store Connect) is already set in `eas.json`.
- **Upload key:** the team has an App Store Connect API key, "Ourlime iOS" (Admin): Key ID `JZLG86DJUT`, Issuer ID `0f6e4946-7110-46c6-8ad7-e40ad80e98ff`. Its key file, `AuthKey_JZLG86DJUT.p8`, was downloaded once and sits in the git-ignored `credentials/ios/` folder on the PC that made the first upload. Never commit it or send it in chat. If it's lost, revoke the key in App Store Connect (Users and Access → Integrations) and make a new one.
- **Upload without questions** (from a PC that has the key file): add these three lines to `submit.production.ios` in `eas.json` for the run, then put `eas.json` back. Don't commit them, because the path only exists on that PC:
  ```json
  "ascApiKeyPath": "./credentials/ios/AuthKey_JZLG86DJUT.p8",
  "ascApiKeyIssuerId": "0f6e4946-7110-46c6-8ad7-e40ad80e98ff",
  "ascApiKeyId": "JZLG86DJUT"
  ```
  Then run `npx eas-cli@latest submit --platform ios --profile production --latest --non-interactive --wait`. iOS 1.3.4 (build 2) was uploaded this way on 23 Dec 2026.
- **On another computer:** run `npx eas-cli@latest credentials --platform ios`, choose App Store Connect API Key, and add the same key once, so Expo stores it for everyone. Or sign in with your Apple ID when `eas submit` asks.
- The first time, EAS asks for an App Store Connect API key or an Apple sign-in. The person who owns the Apple account should do this step. Don't type an Apple password or a one-time code for someone else.
- To make later submits run without questions, add the App Store Connect app ID and an API key to `eas.json` under `submit.production.ios`:
  ```json
  "submit": {
    "production": {
      "ios": {
        "ascAppId": "<numeric App Store Connect app ID>",
        "ascApiKeyPath": "./credentials/ios/AuthKey_XXXXXXXXXX.p8",
        "ascApiKeyIssuerId": "<issuer ID>",
        "ascApiKeyId": "<key ID>"
      }
    }
  }
  ```
  The `credentials/` folder is git-ignored. Never commit the `.p8` file.
- Apple processes the upload in about 5–15 minutes. Then the build appears in App Store Connect → TestFlight. The export-compliance question is pre-answered, because `ios.config.usesNonExemptEncryption` is `false`.
- Testing, store listing, screenshots and the final "Submit for Review" happen in App Store Connect. See `IOS_RELEASE_CHECKLIST.md`.

## 4. Updates without a new build (OTA)

`node scripts/publish-ota.cjs --message "..."` runs `eas update` on the `production` channel for **both** Android and iOS. An iOS build gets every update published for its `expo.version`. As on Android, an update can only change JavaScript and images. Anything native needs a new build: a new library, a config plugin or `app.json` native setting, a permission or entitlement, or a Kotlin or Swift file.

## 5. Signing credentials

- They're stored on Expo, under the project → Credentials → iOS → `com.ourlime.app`. Each build log's "Prepare credentials" step shows the certificate and profile being installed.
- To look at or replace them:
  ```powershell
  npx eas-cli@latest credentials --platform ios
  ```
  This is interactive. Replacing the certificate or profile needs the Apple account owner to sign in.
- **Push notifications:** an APNs key must be uploaded to Firebase (Cloud Messaging → Apple app configuration), or iOS notifications won't arrive. This isn't part of the build.

## 6. Building from a clean copy

Use this when the working folder has other people's uncommitted changes:

```powershell
git worktree add ..\.ios-build-wt HEAD
```

Then, in the new folder:
1. Copy `.env` into the project folder from a PC that has it: git ignores it, so a fresh clone does not include it. `GoogleService-Info.plist` and `google-services.json` are committed, so the copy already has them. EAS installs `node_modules` itself. The git-ignored `credentials/` folder holds only the Android keystore, which iOS doesn't use.
2. Run the build command from section 2.
3. Remove the copy when the upload has finished:
   ```powershell
   git worktree remove --force ..\.ios-build-wt
   ```

> **Note:** EAS leaves out whatever `.easignore` lists, and reads it instead of `.gitignore`. Keep the two the same, except that `.env` must stay out of `.easignore`. Don't add the Firebase files to either. If you do, the iOS build fails at prebuild with a missing Firebase config, or the app starts without its `EXPO_PUBLIC_*` settings.

## 7. Native iOS code in this project

There's no `ios/` folder in git. EAS creates it on every build (`expo prebuild`) from `app.json` and the config plugins in `plugins/`. So:
- iOS native changes go in a config plugin, such as `plugins/withOurlimeCalling.cjs`, which patches `AppDelegate.swift` for PushKit and CallKit calls. Never hand-edit a generated `ios/` folder.
- To inspect the generated project on Windows (it can't compile there):
  ```powershell
  npx expo prebuild --platform ios --no-install
  ```
  Delete the generated `ios/` folder afterwards.

## 8. Fixes already in place (from the 1.3.4 iOS builds on Expo, 22–23 Dec 2026)

| Error in the build log | Cause | Fix (commit) |
|---|---|---|
| "Unknown error" in **Install dependencies** | The Expo Mac used a different Bun version from the lockfile's | `eas.json` → `build.production.ios.bun = "1.4.3"` (1788465) |
| "Unknown error" in **Install dependencies**, second attempt | `bun.lock` was out of date with `package.json` | Regenerated `bun.lock` (96ce66f) |
| "Some pods require a higher minimum deployment target" | Expo SDK 57 needs iOS 16.4 or later | `expo.ios.deploymentTarget = "16.4"` (86a1dbb) |
| "no such module 'RNFBAppCheck'" in **Run fastlane** | With static frameworks, these Swift-imported pods need modular headers | `expo-build-properties` → `ios.extraPods` for RNFBAppCheck, RNVoipPushNotification and RNCallKeep with `modular_headers: true`. The calling plugin also places the AppDelegate code correctly and sets up CallKeep (46501c5). |
| "'didUpdatePushCredentials(_:forType:)' has been renamed to 'didUpdate(_:forType:)'" and "incorrect argument label … expected 'with:forType:'" | Swift renames these Objective-C push library methods | The calling plugin now calls `RNVoipPushNotificationManager.didUpdate(_:forType:)` and `didReceiveIncomingPush(with:forType:)` (8bb7f6f). The next build, f2ee4d6a on 23 Dec 2026, **succeeded**. |

If a build fails, the summary from `build:view` names the step. Open the build on expo.dev and read the full log for that step. "Run fastlane" errors are Xcode compile errors, and the first `error:` line is usually the real one.

## 9. Quick reference

```powershell
npx eas-cli@latest whoami
npx eas-cli@latest build:list --platform ios --limit 5
npx eas-cli@latest build --platform ios --profile production --non-interactive
npx eas-cli@latest build:view <build id>
npx eas-cli@latest submit --platform ios --profile production --latest
```

A test build for the iOS Simulator needs no Apple signing. Add a profile with `"ios": { "simulator": true }` to `eas.json`, then build with that profile. The result is a `.app` you can drag onto a Simulator on a Mac.
