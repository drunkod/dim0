# Wave 51 lint correction
Issue https://github.com/drunkod/dim0/issues/117
Base https://github.com/drunkod/dim0/commit/5890fca9
Remove unnecessary assertion from narrowed canvas record and its unused import; no behavior change. Exact printing press, only commands below; no tests/builds/commits/pushes.
Expected SHA256 b1fc0257aa8be4dad8b83506365d3d7261b4f79181a3025c2e9c9a4b0179e769
/bin/mkdir -p "output/webui/src/features/agent/jazz"
/bin/cp "expected/webui/src/features/agent/jazz/jazz-global-attachment.ts" "output/webui/src/features/agent/jazz/jazz-global-attachment.ts"
/usr/bin/cmp "expected/webui/src/features/agent/jazz/jazz-global-attachment.ts" "output/webui/src/features/agent/jazz/jazz-global-attachment.ts"
/usr/bin/shasum -a 256 "output/webui/src/features/agent/jazz/jazz-global-attachment.ts"
