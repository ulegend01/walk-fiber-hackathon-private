#!/bin/bash
# Builds a SEPARATE development APK (package com.walklab.healthconnect.fixture, label "Walk FIXTURE") that talks to the isolated
# fixture server on loopback (use: adb reverse tcp:8788 tcp:8788). It never installs over the real Walk app and never points at the live API.
# The generated android/ folder is patched for this build only and always restored afterwards.
set -e
cd "$(dirname "$0")/../.."
A=android/app
cp $A/build.gradle /tmp/walk-build.gradle.bak; cp $A/src/main/AndroidManifest.xml /tmp/walk-manifest.bak; cp $A/src/main/res/values/strings.xml /tmp/walk-strings.bak
restore() { cp /tmp/walk-build.gradle.bak $A/build.gradle; cp /tmp/walk-manifest.bak $A/src/main/AndroidManifest.xml; cp /tmp/walk-strings.bak $A/src/main/res/values/strings.xml; }
trap restore EXIT
sed -i "s/applicationId 'com.walklab.healthconnect'/applicationId 'com.walklab.healthconnect.fixture'/" $A/build.gradle
sed -i 's#<string name="app_name">Walk</string>#<string name="app_name">Walk FIXTURE</string>#' $A/src/main/res/values/strings.xml
sed -i 's#<application #<application android:usesCleartextTraffic="true" #' $A/src/main/AndroidManifest.xml
export NODE_ENV=production EXPO_PUBLIC_WALK_API_URL=http://127.0.0.1:8788 GRADLE_USER_HOME=${HOME}/g
rm -rf $A/build/generated/assets
(cd android && ./gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a) > artifacts/build-fixture.log 2>&1
echo EXIT $? >> artifacts/build-fixture.log
cp $A/build/outputs/apk/release/app-release.apk artifacts/walk-fixture-dev.apk
