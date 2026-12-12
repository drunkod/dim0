#!/usr/bin/env bash
set -euo pipefail

# Playwright runs apt-get update via sudo. On hosted Ubuntu 24.04, use
# Ubuntu's signed sources only for this step so unrelated feeds cannot block it.
test -s /etc/apt/sources.list.d/ubuntu.sources
config=$(sudo mktemp /etc/apt/apt.conf.d/99dim0-playwright-XXXXXXXX)
trap 'sudo rm -f "$config"' EXIT
sudo tee "$config" >/dev/null <<'APT'
Dir::Etc::sourcelist "sources.list.d/ubuntu.sources";
Dir::Etc::sourceparts "-";
APT

"$@" playwright install --with-deps chromium
