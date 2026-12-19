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
# Launch the declared native entry activity directly. "monkey" can return zero
# even when it reports that no launchable activity was found.
LAUNCH_OUTPUT="$(adb shell am start -W -n com.shadecode.student.debug/com.shadecode.student.MainActivity 2>&1 | tr -d '\r')"
printf '%s\n' "$LAUNCH_OUTPUT"
printf '%s\n' "$LAUNCH_OUTPUT" | grep -Fq "Status: ok"
adb shell pm path com.shadecode.student.debug
APP_PID="$(adb shell pidof com.shadecode.student.debug | tr -d '\r')"
if [[ -z "$APP_PID" ]]; then
  echo "Shadecode Student MainActivity did not leave a running application process." >&2
  exit 1
fi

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
