#!/bin/bash
# EMULATOR-ONLY development APK: x86_64, same package/signer as Walk, talks to the isolated fixture server via the emulator's host alias
# (http://10.0.2.2:8788). Cleartext is enabled for this build only. It is NOT the public ARM64 release and must never be published.
set -e
cd "$(dirname "$0")/../.."
A=android/app
cp $A/src/main/AndroidManifest.xml /tmp/walk-manifest-emu.bak
restore() { cp /tmp/walk-manifest-emu.bak $A/src/main/AndroidManifest.xml; }
trap restore EXIT
sed -i 's#<application #<application android:usesCleartextTraffic="true" #' $A/src/main/AndroidManifest.xml
export NODE_ENV=production EXPO_PUBLIC_WALK_API_URL=http://10.0.2.2:8788 GRADLE_USER_HOME=${HOME}/g
rm -rf $A/build/generated/assets
(cd android && ./gradlew.bat :app:assembleRelease -PreactNativeArchitectures=x86_64) > artifacts/build-emulator.log 2>&1
echo EXIT $? >> artifacts/build-emulator.log
cp $A/build/outputs/apk/release/app-release.apk artifacts/walk-emulator-x86_64-fixture.apk
