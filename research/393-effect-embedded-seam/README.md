# DIM0 #393: embedded explicit-save research overlay

This branch stores an **unapplied research patch**. No production renderer, dependencies, validator, runtime or permissions change on this branch. Do not merge this patch into the product or apply it to a live checkout.

- Tested product base: `8105f4fe0f640b93dfc1215a1a386b18d133e877` (tree `9fa3b057e9859aadd01583130a1044841ebcf76a`).
- Patch: `40016` bytes; SHA-256 `1699a3cf59b7bd5ee5325ad0e3f791438d52fea284b011b3f67c24224f04dc7a`.
- Separate opt-in fixture with Effect UI 4.2.0, complete validator matrix, scoped mount/unmount and real local stale-Save check. The product-path overlay requires an explicit test host; the unconfigured host displays a static fallback. No automatic production engine.

In a **disposable** dependency-ready checkout of the exact base, run:

    git apply /path/to/embedded-seam.patch
    QA_EFFECT_PACKAGE=/path/to/separately-installed-effect-4.2.0 \
      QA_CHROME=/path/to/disposable/chromium \
      QA_393_STALE=1 bash .fixture393/run.sh

The patch contains `.fixture393/README.md` with the full setup and exact local compiler-validation command. It expects existing locked product test dependencies and a separately installed Effect 4.2.0 package; it does not change those dependency pins. Only synthetic accounts and a private loopback Jazz/SQLite fixture were used. No live model, full production SPA, Mac, deployment or CI. [Issue results](https://github.com/drunkod/dim0/issues/393#issuecomment-7862890050).
