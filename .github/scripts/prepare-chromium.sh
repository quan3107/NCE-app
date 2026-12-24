#!/usr/bin/env bash
# Use the runner's system libraries when they already support headless Chromium.
set -euo pipefail
cd "$(dirname "$0")/../../frontend"
npx playwright install --only-shell chromium
if ! node -e "require('@playwright/test').chromium.launch().then(browser => browser.close())"; then
  npx playwright install-deps chromium
fi
