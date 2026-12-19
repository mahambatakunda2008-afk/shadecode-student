#!/usr/bin/env bash
set -euo pipefail

# The emulator action executes its script input as a single command. Keep the
# control flow in this checked-in Bash file so loops/functions are parsed whole.
PACKAGE_MANAGER_READY=false
for attempt in $(seq 1 24); do
  if adb shell cmd package list packages >/dev/null 2>&1; then
    sleep 5
    if adb shell cmd package list packages >/dev/null 2>&1; then
      sleep 5
      if adb shell cmd package list packages >/dev/null 2>&1; then
        PACKAGE_MANAGER_READY=true
        break
      fi
    fi
  fi
  adb wait-for-device
  sleep 5
done
if [[ "$PACKAGE_MANAGER_READY" != true ]]; then
  echo "Android Package Manager did not become stable after emulator boot." >&2
  exit 1
fi

install_with_retry() {
  local apk_path="$1"
  local attempt
  for attempt in 1 2 3; do
    if adb install --no-streaming -r "$apk_path"; then
      return 0
    fi
    adb wait-for-device
    adb shell cmd package list packages >/dev/null 2>&1 || true
    sleep 10
  done
  echo "Package Manager did not accept install after 3 attempts: $apk_path" >&2
  return 1
}

install_with_retry app/build/outputs/apk/debug/app-debug.apk
# Launch asynchronously, then verify the real process and resumed activity.
# "am start -W" has a short internal wait timeout on slow TCG-only hosted emulators;
# it can report Status: timeout even while Android is still starting the activity.
LAUNCH_OUTPUT="$(adb shell am start -n com.shadecode.student.debug/com.shadecode.student.MainActivity 2>&1 | tr -d '\r')"
printf '%s\n' "$LAUNCH_OUTPUT"
printf '%s\n' "$LAUNCH_OUTPUT" | grep -Fq "Starting: Intent"
adb shell pm path com.shadecode.student.debug
APP_PID=""
RESUMED_ACTIVITY=""
for attempt in $(seq 1 60); do
  APP_PID="$(adb shell pidof com.shadecode.student.debug 2>/dev/null | tr -d '\r' || true)"
  RESUMED_ACTIVITY="$(adb shell dumpsys activity activities 2>/dev/null | grep -E 'mResumedActivity|topResumedActivity' | grep -F 'com.shadecode.student.MainActivity' || true)"
  if [[ -n "$APP_PID" && -n "$RESUMED_ACTIVITY" ]]; then
    break
  fi
  sleep 2
done
if [[ -z "$APP_PID" || -z "$RESUMED_ACTIVITY" ]]; then
  echo "Shadecode Student MainActivity did not reach a resumed foreground state within 120 seconds." >&2
  echo "Application PID: ${APP_PID:-<none>}" >&2
  echo "Resumed activity: ${RESUMED_ACTIVITY:-<none>}" >&2
  adb logcat -d -t 500 -s AndroidRuntime:E ActivityTaskManager:W
  exit 1
fi
printf 'Shadecode Student foreground activity verified; PID %s\n%s\n' "$APP_PID" "$RESUMED_ACTIVITY"

TEST_APK="app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"
test -s "$TEST_APK"
install_with_retry "$TEST_APK"
TEST_RUNNER="$(adb shell pm list instrumentation | tr -d '\r' | awk '/androidx.test.runner.AndroidJUnitRunner/ { sub(/^instrumentation:/, ""); sub(/ .*/, ""); print; exit }')"
if [[ -z "$TEST_RUNNER" ]]; then
  echo "AndroidJUnitRunner was not registered after installing the test APK." >&2
  exit 1
fi
TEST_OUTPUT="$(adb shell am instrument -w -r "$TEST_RUNNER" 2>&1 | tr -d '\r')"
printf '%s\n' "$TEST_OUTPUT"
printf '%s\n' "$TEST_OUTPUT" | grep -Eq 'OK .*[0-9]+ tests?'
