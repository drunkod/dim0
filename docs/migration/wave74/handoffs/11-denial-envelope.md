# Wave 74 corrective packet 11
Issue https://github.com/drunkod/dim0/issues/131
Prior contract https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md
Local candidate 47e6c363. First native Helium journey reached denial and observed zero restore requests, but fixture compared raw {error:user_declined}. Native board-tools.ts returns a soft error; executeToolCall in agent-loop.ts normalizes through toolRejected in tool-result.ts. Match the exact normalized envelope; do not change production code or weaken the no-request assertion.
Copy only the supplied exact file. No design, build, test, commit or push. Execute these literal commands:
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave74-restore-turn.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-restore-turn.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave74-restore-turn.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-restore-turn.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave74-restore-turn.mjs
