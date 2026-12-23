const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withInfoPlist,
  withMainActivity,
  withMainApplication,
} = require('@expo/config-plugins');
const { copyNativeSources, readAndroidPackage } = require('./androidPackage.cjs');

const ANDROID_PERMISSIONS = [
  'android.permission.MANAGE_OWN_CALLS',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MICROPHONE',
  'android.permission.FOREGROUND_SERVICE_CAMERA',
  'android.permission.USE_FULL_SCREEN_INTENT',
  'android.permission.WAKE_LOCK',
  'android.permission.VIBRATE',
];

function withCallingInfo(config) {
  return withInfoPlist(config, (result) => {
    const modes = new Set(result.modResults.UIBackgroundModes || []);
    ['audio', 'voip', 'remote-notification'].forEach((mode) => modes.add(mode));
    result.modResults.UIBackgroundModes = [...modes];
    return result;
  });
}

/** Permissions that call-SDK dependencies merge in but Ourlime never uses; Play asks for a declaration for each one it finds. */
const UNUSED_MERGED_PERMISSIONS = ['android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION'];

/** Hardware the permissions above would otherwise make Play treat as required, which hides the app from tablets and Chromebooks. */
const OPTIONAL_HARDWARE_FEATURES = [
  'android.hardware.telephony',
  'android.hardware.camera',
  'android.hardware.camera.autofocus',
  'android.hardware.microphone',
  'android.hardware.bluetooth',
];

function withCallingAndroid(config) {
  return withAndroidManifest(config, (result) => {
    const manifest = result.modResults.manifest;
    manifest.$['xmlns:tools'] ||= 'http://schemas.android.com/tools';
    manifest['uses-permission'] ||= [];
    manifest['uses-feature'] ||= [];
    OPTIONAL_HARDWARE_FEATURES.forEach((feature) => {
      const existingFeature = manifest['uses-feature'].find((entry) => entry.$['android:name'] === feature);
      if (existingFeature) existingFeature.$['android:required'] = 'false';
      else manifest['uses-feature'].push({ $: { 'android:name': feature, 'android:required': 'false' } });
    });
    UNUSED_MERGED_PERMISSIONS.forEach((permission) => {
      manifest['uses-permission'] = manifest['uses-permission'].filter((entry) => entry.$['android:name'] !== permission);
      manifest['uses-permission'].push({ $: { 'android:name': permission, 'tools:node': 'remove' } });
    });
    const existing = new Set(manifest['uses-permission'].map((permission) => permission.$['android:name']));
    ANDROID_PERMISSIONS.forEach((permission) => {
      if (!existing.has(permission)) manifest['uses-permission'].push({ $: { 'android:name': permission } });
    });
    if (manifest.application && manifest.application.length > 0) {
      const application = manifest.application[0];
      application.$['android:largeHeap'] = 'true';
      const mainActivity = (application.activity || []).find((activity) => activity.$['android:name'] === '.MainActivity');
      if (mainActivity) {
        mainActivity.$['android:supportsPictureInPicture'] = 'true';
        mainActivity.$['android:resizeableActivity'] = 'true';
      }
      application.service ||= [];
      if (!application.service.some((service) => service.$['android:name'] === '.OurlimeOngoingCallService')) {
        application.service.push({ $: {
          'android:name': '.OurlimeOngoingCallService',
          'android:exported': 'false',
          'android:foregroundServiceType': 'microphone|camera',
        } });
      }
    }
    return result;
  });
}

function withCallingMainApplication(config) {
  return withMainApplication(config, (result) => {
    if (result.modResults.language !== 'kt') return result;
    let source = result.modResults.contents;
    if (!source.includes('add(OurlimeIncomingCallPackage())')) {
      source = source.replace(
        /PackageList\(this\)\.packages\.apply \{/,
        'PackageList(this).packages.apply {\n          add(OurlimeIncomingCallPackage())',
      );
    }
    result.modResults.contents = source;
    return result;
  });
}

function withCallingMainActivity(config) {
  return withMainActivity(config, (result) => {
    if (result.modResults.language !== 'kt') return result;
    let source = result.modResults.contents;
    if (!source.includes('import android.os.Build')) {
      source = source.replace('import android.os.Bundle', 'import android.os.Bundle\nimport android.os.Build');
    }
    if (!source.includes('import android.content.Intent')) {
      source = source.replace('import android.os.Bundle', 'import android.os.Bundle\nimport android.content.Intent');
    }
    if (!source.includes('import android.view.WindowManager')) {
      source = source.replace('import android.content.Intent', 'import android.content.Intent\nimport android.view.WindowManager');
    }
    if (!source.includes('OurlimeIncomingCallModule.captureIntent(this, intent)')) {
      source = source.replace('super.onCreate(null)', 'super.onCreate(null)\n    OurlimeIncomingCallModule.captureIntent(this, intent)');
    }
    if (!source.includes('override fun onNewIntent(intent: Intent)')) {
      const marker = '  /**\n   * Returns the name of the main component registered from JavaScript.';
      const method = `  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    OurlimeIncomingCallModule.captureIntent(this, intent)
  }

`;
      source = source.replace(marker, `${method}${marker}`);
    }
    if (!source.includes('import android.content.res.Configuration')) {
      source = source.replace('import android.os.Bundle', 'import android.os.Bundle\nimport android.content.res.Configuration');
    }
    if (!source.includes('OurlimePictureInPicture.onUserLeaveHint(this)')) {
      const marker = '  /**\n   * Returns the name of the main component registered from JavaScript.';
      const methods = `  override fun onUserLeaveHint() {
    super.onUserLeaveHint()
    OurlimePictureInPicture.onUserLeaveHint(this)
  }

  override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
    super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
    OurlimePictureInPicture.onModeChanged(isInPictureInPictureMode)
  }

`;
      source = source.replace(marker, `${methods}${marker}`);
    }
    if (!source.includes('private fun configureIncomingCallWindow(intent: Intent?)')) {
      source = source.replaceAll(
        '    OurlimeIncomingCallModule.captureIntent(this, intent)',
        '    configureIncomingCallWindow(intent)\n    OurlimeIncomingCallModule.captureIntent(this, intent)',
      );
      const marker = '  /**\n   * Returns the name of the main component registered from JavaScript.';
      const method = `  private fun configureIncomingCallWindow(intent: Intent?) {
    if (intent?.action?.startsWith("${readAndroidPackage(config)}.INCOMING_CALL_") != true) return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
      )
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
  }

`;
      source = source.replace(marker, `${method}${marker}`);
    }
    result.modResults.contents = source;
    return result;
  });
}

function withCallingAndroidSources(config) {
  return withDangerousMod(config, ['android', async (result) => {
    copyNativeSources(
      result.modRequest.platformProjectRoot,
      path.join(__dirname, 'native-call'),
      ['OurlimeIncomingCallModule.kt', 'OurlimeIncomingCallPackage.kt', 'OurlimeOngoingCallService.kt', 'OurlimePictureInPicture.kt'],
      readAndroidPackage(config),
    );
    return result;
  }]);
}

function patchSwiftAppDelegate(source) {
  if (source.includes('OURLIME_NATIVE_CALLING')) return source;
  let next = source;
  next = next.replace('import Expo', 'import Expo\nimport PushKit\nimport RNCallKeep\nimport RNVoipPushNotification');
  // RNFB's Swift plugin may add configure twice; install the provider before configuring Firebase.
  if (next.includes('RNFBAppCheckModule.sharedInstance()')) {
    next = next.replace(/^[ \t]*RNFBAppCheckModule\.sharedInstance\(\)[ \t]*\r?\n/gm, '');
    let configured = false;
    next = next.replace(/^([ \t]*)FirebaseApp\.configure\(\)[ \t]*$/gm, (_match, indent) => {
      if (configured) return '';
      configured = true;
      return `${indent}RNFBAppCheckModule.sharedInstance()\n${indent}FirebaseApp.configure()`;
    });
  }
  next = next.replace(/class AppDelegate:\s*ExpoAppDelegate\s*\{/, 'class AppDelegate: ExpoAppDelegate, PKPushRegistryDelegate {');
  const launchMarker = 'public override func application(';
  const launchIndex = next.indexOf(launchMarker);
  if (launchIndex >= 0) {
    const returnIndex = next.indexOf('return super.application', launchIndex);
    if (returnIndex >= 0) next = `${next.slice(0, returnIndex)}RNCallKeep.setup(["appName": "Ourlime", "supportsVideo": true, "maximumCallGroups": "1", "maximumCallsPerCallGroup": "1", "includesCallsInRecents": true])\n    RNVoipPushNotificationManager.voipRegistration()\n    ${next.slice(returnIndex)}`;
  }
  // The Expo template declares ReactNativeDelegate after AppDelegate.
  const reactDelegateIndex = next.indexOf('\nclass ReactNativeDelegate');
  const finalBrace = reactDelegateIndex < 0 ? next.lastIndexOf('}') : next.lastIndexOf('}', reactDelegateIndex);
  if (finalBrace < 0) return next;
  const methods = `

  // OURLIME_NATIVE_CALLING: PushKit must report CallKit before the JS bridge starts.
  public func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
    RNVoipPushNotificationManager.didUpdatePushCredentials(pushCredentials, forType: type.rawValue)
  }

  public func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {}

  public func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload, for type: PKPushType, completion: @escaping () -> Void) {
    let data = payload.dictionaryPayload
    guard let callId = data["callId"] as? String else { completion(); return }
    RNVoipPushNotificationManager.didReceiveIncomingPush(withPayload: payload, forType: type.rawValue)
    guard (data["type"] as? String) == "incoming_call" else { completion(); return }
    let callerName = data["callerName"] as? String ?? "Ourlime call"
    let handle = data["callerUserName"] as? String ?? callerName
    let isVideo = (data["callType"] as? String) == "video"
    RNCallKeep.reportNewIncomingCall(
      callId,
      handle: handle,
      handleType: "generic",
      hasVideo: isVideo,
      localizedCallerName: callerName,
      supportsHolding: true,
      supportsDTMF: true,
      supportsGrouping: false,
      supportsUngrouping: false,
      fromPushKit: true,
      payload: data,
      withCompletionHandler: completion
    )
    let expiresAtMs = (data["expiresAtMs"] as? NSNumber)?.doubleValue ?? ((Date().timeIntervalSince1970 * 1000) + 45000)
    let remainingSeconds = max(0, (expiresAtMs - (Date().timeIntervalSince1970 * 1000)) / 1000)
    DispatchQueue.main.asyncAfter(deadline: .now() + remainingSeconds) {
      if RNCallKeep.isCallActive(callId) {
        RNCallKeep.endCall(withUUID: callId, reason: 3)
      }
    }
  }
`;
  return `${next.slice(0, finalBrace)}${methods}${next.slice(finalBrace)}`;
}

function withCallingAppDelegate(config) {
  return withDangerousMod(config, ['ios', async (result) => {
    const projectName = result.modRequest.projectName;
    const appDelegatePath = path.join(result.modRequest.platformProjectRoot, projectName, 'AppDelegate.swift');
    if (fs.existsSync(appDelegatePath)) {
      const source = fs.readFileSync(appDelegatePath, 'utf8');
      fs.writeFileSync(appDelegatePath, patchSwiftAppDelegate(source));
    }
    return result;
  }]);
}

module.exports = function withOurlimeCalling(config) {
  return withCallingAppDelegate(
    withCallingAndroidSources(
      withCallingMainActivity(
        withCallingMainApplication(
          withCallingAndroid(withCallingInfo(config)),
        ),
      ),
    ),
  );
};
