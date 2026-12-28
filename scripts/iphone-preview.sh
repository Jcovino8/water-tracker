#!/bin/bash
# Instant iPhone-sized preview in Chrome (no Xcode needed). iPhone 15 Pro = 393x852.
URL="${1:-https://water-tracker-blush.vercel.app}"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --user-data-dir="$HOME/.tally-iphone-preview" --no-first-run \
  --app="$URL" --window-size=393,852 \
  --user-agent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" \
  >/dev/null 2>&1 &
