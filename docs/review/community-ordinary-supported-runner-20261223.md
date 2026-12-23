# #397 ordinary acceptance: supported runner contract

Source candidate: `d4c22da48159b91edc2e90859a4e4c76fc68fe0e`. This is a source-derived preflight only. The reported [50/50 and corrected-layout typecheck exit 0](https://github.com/drunkod/dim0/commit/4dab136b01748c07a28e444967ced1bc77f4fb2c) were on Node 24.24.0, outside the WebUI manifest's declared major ranges. No new build, test, listener, browser, migration or deployment was performed for this note.

## Two dependency graphs, one compatible runner selection

| Area | Exact source | Declared constraint |
| --- | --- | --- |
| Root hint / React WebUI | `.nvmrc` says 20; `webui/package.json` blob `8ab5051228ed324ba9ca2567035756219dd2ebde` permits ^20 or ^22; npm lock `df63b474…` | Locked required snakecase-keys 9.0.2 and Kysely 0.29.9 require >=22; Vite 7.3.2 requires >=22.12 on Node 22, jsdom 29.1.1 >=22.13 on Node 22. Node 20 is not compatible with this complete frozen graph. Node 24/25 are outside the root WebUI manifest even if individual tools run. |
| Patchboard | `integrations/patchboard/package.json` blob `6663ff01fb02eacc439db8dda5bbef4ab0c67072`, `pnpm-lock.yaml` blob `8ba1b581dfd073428f7d08e0fd4cdf3959cd2503` | pnpm 12.11.2; server links checked-in account-domain and jazz-schema workspaces, locks TSX 4.23.15, TypeScript 7.0.2 and Jazz 2.0.0-beta.5. Jazz declares Node >=22.18. For the entire Patchboard web build the locked Vite 8.3.1/undici 8.12.4 dependency chain requires >=22.19 on Node 22. |
| Platform | Exact lock and available installed platform-specific dependencies | Preserve the local canvas-harness tarball and matching SWC/esbuild/Tailwind/Rollup binaries; Jazz native artifacts must correspond to the actual OS/architecture (Linux glibc is not musl). Do not substitute global packages or regenerated bindings. |

For a shared runner covering both frontend test/build and ordinary server typecheck, select an already provisioned **Node 22.x at least 22.19.0** with the corresponding lock-matched package trees and check the actual package-manager/platform support. This is a conservative source-derived floor, not a proven available runner or an upgrade recommendation. The previously observed Patchboard Node 26.14.0 is a historical server reference, not a supported React WebUI acceptance version. No change to .nvmrc, container base, locks, or dependency versions is proposed here.

## Build-only evidence sequence

- Confirm exact clean repository SHA, complete source tree and sibling source paths before any check; record Node/npm/pnpm versions, OS/arch, lock and local tarball identities. Existing dependencies must already match the platform and lock. Do not copy real environment files, install or regenerate anything for this packet.
- React WebUI: in `webui`, existing `npm run type-check` runs the app TypeScript check. `npm run build` builds the mini-app into `public/mini-app`, then tsc -b and host Vite, producing `dist`. Use a vetted disposable non-production build environment with optional/private features off; record command, keys without secret values, duration, exit and log digest. Keep a sorted relative-path/SHA-256 manifest of *all* emitted files, including service worker and `mini-app/**`, not only index.html or Vite entry (Workbox excludes mini-app from precache).
- Patchboard: from `integrations/patchboard`, `pnpm --filter @patchboard/server typecheck` is source-only tsc --noEmit; server manifest has no build artifact script. `pnpm build` builds only the separate Patchboard web package, not the server. Keep that evidence separate from the React WebUI build. Do not run broad verify or demo/launch scripts as build-only checks.
- Focused Vitest on the declared supported runner remains a separate gate; keep the exact selection and report. Do not infer this result from the Node24 diagnostic. Current browser/geometry and shared interaction evidence are owned by the independent QA lead; no historical screenshots certify this candidate.

**Status:** exact source contracts checked by independent reviewers. Supported runner not available to this team; no new tests or typechecks executed. The combined artifact digest and current browser acceptance remain unverified.
