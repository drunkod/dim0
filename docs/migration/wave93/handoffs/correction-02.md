# Wave 93 correction 02 — #81, PR #219 webui regression
Issue: https://github.com/drunkod/dim0/issues/81
Hosted failure: https://github.com/drunkod/dim0/actions/runs/47539914041/job/145735625020
Restore missing Russian labels used by the existing observation selector without modifying the selector behavior. Supply the actual ordinary board URL via the router mock in its existing component tests, because the new controller also reads router state. Preserve original test assertions. Architect authored exact bytes and hashes. Copy the following from the isolated output working directory and stop; no builds, tests, git, edits, or research.
cp /Users/test/work/wave93-rptt1a5r/correction-02/expected/webui/src/i18n/locales/ru.json webui/src/i18n/locales/ru.json
cp /Users/test/work/wave93-rptt1a5r/correction-02/expected/webui/src/features/agent/jazz/jazz-board-observation.test.tsx webui/src/features/agent/jazz/jazz-board-observation.test.tsx
