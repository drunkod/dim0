# #210 frontend qualification and Wave 55 typecheck

At inspection ea25d924 had the Patchboard Jazz checks workflow queued. The separate .github/workflows/tests.yml WebUI job installs with npm ci then invokes make lint-ui, which expands to npm run check-all (tsc -p tsconfig.app.json --noEmit plus eslint). Its pull_request base branch filters match main, epic/**, review/** and two named older branches, not feat/wave52-linked-revision-invitation. #210 therefore has no full clean frontend typecheck job on its current stacked base. Native browser jobs perform npm ci and Vite build, not the full application typecheck.

Do not reinstall into the reused MacBook dependency symlink. A direct local app typecheck exited 2 with the existing Tiptap/floating-ui duplicate-type errors and one newly authored test mock error (JazzThreadCommand is a create/mutate union). The exact correction narrows expectedVersion with the in operator. Rerun targeted tests and typecheck, record results; require the clean hosted full typecheck after retargeting to main.

- [Workflow](https://github.com/drunkod/dim0/blob/ea25d924/.github/workflows/tests.yml)
- [WebUI package](https://github.com/drunkod/dim0/blob/ea25d924/webui/package.json)
- [Makefile](https://github.com/drunkod/dim0/blob/ea25d924/Makefile)
