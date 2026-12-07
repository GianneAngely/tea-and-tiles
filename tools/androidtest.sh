#!/bin/zsh
# Android app test on the headless emulator (no window, audio output off): install, launch, screenshots in both
# orientations, Back = pause, WebView devtools forwarded to :9444 for tools/roomtest.mjs.
# usage: tools/androidtest.sh <apk> <outDir>
set -e
ADB=$HOME/Library/Android/sdk/platform-tools/adb
APK=$1; OUT=$2; PKG=io.itch.gianneangely.teaandtiles
mkdir -p $OUT
$ADB install -r "$APK" >/dev/null
$ADB shell cmd media_session volume --stream 3 --set 0 >/dev/null 2>&1 || true
$ADB shell settings put system accelerometer_rotation 0
$ADB shell settings put system user_rotation 0
$ADB shell am force-stop $PKG
$ADB shell am start -n $PKG/.MainActivity >/dev/null
sleep 12
$ADB exec-out screencap -p > $OUT/android_portrait_title.png
$ADB shell settings put system user_rotation 1
sleep 5
$ADB exec-out screencap -p > $OUT/android_landscape_title.png
PID=$($ADB shell pidof $PKG | tr -d '\r')
$ADB forward tcp:9444 localabstract:webview_devtools_remote_$PID >/dev/null
echo "pid $PID, devtools on :9444"
