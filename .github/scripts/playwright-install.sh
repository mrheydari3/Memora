#!/usr/bin/env bash
#
# Install Playwright's browsers and their system packages, and retry this step
# only.
#
# `playwright install --with-deps` runs the apt install of every package a
# browser needs but never refreshes the lists it reads. On a fresh runner those
# lists are empty or stale, so the install reports each dependency as
# "Unable to locate package" and exits 100 before a single spec runs. That is
# what failed the `e2e (production export)` job in run 48420057506:
# fonts-unifont, xfonts-cyrillic, xfonts-scalable, fonts-ipafont-gothic,
# fonts-wqy-zenhei, fonts-tlwg-loma-otf and fonts-freefont-ttf had no candidate
# on the ubuntu-26.04 image.
#
# Usage: playwright-install.sh chromium webkit
set -euo pipefail

attempts=3

for attempt in $(seq 1 "${attempts}"); do
  if sudo apt-get update -y && npx playwright install --with-deps "$@"; then
    exit 0
  fi
  echo "playwright install attempt ${attempt} of ${attempts} failed" >&2
  sleep 10
done

exit 1
