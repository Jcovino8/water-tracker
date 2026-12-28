#!/bin/bash
# Opens Tally in the real iOS Simulator (needs Xcode from the App Store).
# Usage: scripts/iphone-sim.sh [url]   (default: production; use http://localhost:3000 for local dev)
set -e
URL="${1:-https://water-tracker-blush.vercel.app}"
if [ ! -d /Applications/Xcode.app ]; then
  echo "Xcode isn't installed yet. Opening the App Store page..."; open "macappstore://apps.apple.com/app/id497799835"; exit 1
fi
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
xcodebuild -runFirstLaunch >/dev/null 2>&1 || true
if ! xcrun simctl list runtimes | grep -q "iOS"; then
  echo "Downloading the iOS simulator runtime (several GB, one time)..."
  xcodebuild -downloadPlatform iOS
fi
DEVICE=$(xcrun simctl list devices available | grep -E "iPhone [0-9]+ Pro \(" | grep -v Max | tail -1 | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')
[ -z "$DEVICE" ] && DEVICE=$(xcrun simctl list devices available | grep iPhone | tail -1 | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')
xcrun simctl boot "$DEVICE" 2>/dev/null || true
# Xcode 27+ ships DeviceHub; older versions ship Simulator
if [ -d /Applications/Xcode.app/Contents/Applications/DeviceHub.app ]; then open /Applications/Xcode.app/Contents/Applications/DeviceHub.app; else open -a Simulator; fi
xcrun simctl bootstatus "$DEVICE" -b >/dev/null
xcrun simctl openurl "$DEVICE" "$URL"
echo "Opened $URL on the simulator."
