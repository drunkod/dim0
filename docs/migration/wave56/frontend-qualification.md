# #210/#211 frontend qualification

The Tests workflow selects main, epic/**, review/** and two specific older bases. The current stacked feature bases for #210 and #211 are excluded. Its clean job uses npm ci and make lint-ui, which expands to npm run check-all, including tsc -p tsconfig.app.json --noEmit. The Patchboard native-browser matrix uses npm ci and Vite, not that full typecheck. See [Wave 55 findings](https://github.com/drunkod/dim0/blob/01411667/docs/migration/wave55/210-frontend-qualification.md).

#208's clean WebUI job succeeded on main base. For each later retarget, require the clean hosted WebUI job and record its actual result. Do not rebuild dependency trees on the nearly full MacBook or equate a Vite build with tsc. Inspect hosted logs when available.
