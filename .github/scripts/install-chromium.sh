#!/usr/bin/env bash
set -euo pipefail

# Playwright runs apt-get update via sudo. On hosted Ubuntu 24.04, use
# Ubuntu's signed sources only for this step so unrelated feeds cannot block it.
sources=/etc/apt/sources.list.d/ubuntu.sources
if ! test -f "$sources"; then
  echo "::error::Chromium setup: $sources is missing or not a regular file. Check the Ubuntu runner image." >&2
  exit 1
elif ! test -s "$sources"; then
  echo "::error::Chromium setup: $sources is empty. Check the Ubuntu runner image." >&2
  exit 1
fi
config=$(sudo mktemp /etc/apt/apt.conf.d/99dim0-playwright-XXXXXXXX)
trap 'sudo rm -f "$config"' EXIT
sudo tee "$config" >/dev/null <<'APT'
Dir::Etc::sourcelist "sources.list.d/ubuntu.sources";
Dir::Etc::sourceparts "-";
APT

"$@" playwright install --with-deps chromium
