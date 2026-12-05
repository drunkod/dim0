# Wave 75 / 03-model-resolver
Issue https://github.com/drunkod/dim0/issues/118
Pinned local baseline e9ad087a06cb1bf487c9503fc7130d6a3d2d8ebf.
Original resolver: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/engine/services/local-llm.ts
Precedents: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave64/acceptance.md, docs/migration/wave74/acceptance.md.
Keep the existing account-local preferences schema backwards compatible. Add only an optional managedModel string, absent means existing BYOK. Never store discovered catalog, entitlement, or credentials in Jazz. Managed auto and explicit selections must be in the current capability list, with no silent fallback. The hook pins discovery results to the exact account pair and cancels stale component updates. Reuse shared model routing UI, expose only advertised IDs and explicit BYOK. Preserve the existing manual provider/key inputs and saved-key behavior.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-model-config.ts output/webui/src/features/agent/jazz/jazz-model-config.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-model-config.ts output/webui/src/features/agent/jazz/jazz-model-config.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-model-config.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-model-config.test.ts output/webui/src/features/agent/jazz/jazz-model-config.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-model-config.test.ts output/webui/src/features/agent/jazz/jazz-model-config.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-model-config.test.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-model-settings.tsx output/webui/src/features/agent/jazz/jazz-managed-model-settings.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-model-settings.tsx output/webui/src/features/agent/jazz/jazz-managed-model-settings.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-model-settings.tsx
