#!/bin/bash
set -euo pipefail

app="$RUNNER_TEMP/build/Build/Products/Debug-iphonesimulator/App.app"
device=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
groups = json.load(sys.stdin)["devices"]
print(next(d["udid"] for key in sorted(groups, reverse=True) if "SimRuntime.iOS-" in key
           for d in groups[key] if d["name"].startswith("iPhone")))
')
xcrun simctl bootstatus "$device" -b
xcrun simctl ui "$device" appearance light
xcrun simctl install "$device" "$app"
xcrun simctl launch "$device" com.example.together

# Check the rendered app in WKWebView. A running process can still have a blank web view.
xcrun swiftc scripts/ios-welcome.swift -o "$RUNNER_TEMP/check-welcome"
for _ in {1..10}; do
  sleep 3
  xcrun simctl io "$device" screenshot "$RUNNER_TEMP/welcome.png"
  if "$RUNNER_TEMP/check-welcome" "$RUNNER_TEMP/welcome.png"; then
    node scripts/ios-dark.mjs "$RUNNER_TEMP/welcome.png"
    echo "The simulator rendered the sample feed and album connection button."
    exit 0
  fi
done
echo "::error::The simulator did not reach the sample feed."
exit 1
