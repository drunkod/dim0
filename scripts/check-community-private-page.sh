#!/usr/bin/env bash
# No dependency installs. Fixture and live browser lanes are distinct.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
mode="${1:-fixtures}"
server=integrations/patchboard/apps/server
echo "DIM0_QA_SHA=$(git rev-parse HEAD) NODE=$(node --version) MODE=$mode"
case "$mode" in
  fixtures)
    node --experimental-transform-types --test \
      "$server/src/account-adapters/personal-page-write-fence.test.mjs" \
      "$server/src/account-adapters/personal-page-attempt-witness.test.mjs" \
      "$server/src/account-adapters/personal-page-write-fence.restart.fixture.test.mjs" \
      "$server/src/account-adapters/personal-page-write-reconciliation.test.mjs" \
      "$server/src/private-auth/page-oauth-bearer-authority.test.mjs" \
      "$server/src/private-auth/page-oauth-grant-origin.test.mjs" \
      "$server/src/private-auth/page-oauth-approval-phases.test.mjs" \
      "$server/src/private-auth/page-oauth-refresh-boundary.test.mjs" \
      "$server/test/personal-page-jazz-storage.fixture.test.mjs" \
      "$server/test/personal-page-provider.fixture.test.mjs" \
      "$server/test/personal-page-read-origin-composition.test.mjs" \
      "$server/test/personal-page-read-pilot-loopback.test.mjs"
    ;;
  webui)
    cd webui
    test -x node_modules/.bin/vitest || { echo "BLOCKED: existing locked WebUI dependencies not available" >&2; exit 2; }
    node_modules/.bin/vitest run \
      src/features/board/community-page/chronicle-read.test.ts \
      src/features/board/community-page/community-page-surface-chronicle-loading.test.tsx \
      src/features/board/community-page/model.test.tsx \
      src/features/board/community-page/participant-page.test.tsx \
      src/features/board/community-page/personal-layout.test.ts \
      src/features/board/community-page/schedule-display.test.tsx \
      src/features/board/community-page/schedule-supplement.test.ts \
      src/features/board/community-page/queue-rank.test.ts \
      src/features/board/components/board-view-community-shell.test.tsx \
      src/features/board/harness/chrome/collab-status.test.tsx \
      src/features/board/harness/chrome/toolbar-community-page.test.tsx \
      src/features/board/harness/node-types/applet/community-page-card.test.tsx
    ;;
  native-board)
    : "${DIM0_QA_CHROMIUM:?Set existing Chromium executable for isolated loopback browser}"
    : "${DIM0_QA_BACKEND:?Set exact source-identical backend checkout with locked dependencies}"
    : "${DIM0_QA_EVIDENCE:?Set new private evidence directory}"
    test -x "$DIM0_QA_CHROMIUM" || { echo "BLOCKED: Chromium not executable" >&2; exit 2; }
    test -d webui/dist || { echo "BLOCKED: exact candidate WebUI build not available" >&2; exit 2; }
    node webui/e2e/community-preview-rank-mac.mjs
    ;;
  *) echo "Use fixtures | webui | native-board; native private Page acceptance is separate (see docs/community-page-acceptance-20261223.md)" >&2; exit 2;;
esac
