# Downstream reconciliation

Pinned candidate after integrator reconciliation: 40a498f1fea3e316e6da3785035368306d31316b. Original Wave99 head c5791d691e84edd095ed798f8d4475708d83a4e8. Verify original Wave99 is ancestor, corrected Wave98 #224 is ancestor, main merge of #223 retained. Use ordinary merge commits (no force push), verify non-overlapping intended changes, compare Wave99 acceptance and exact topic-correction files, clean status and current head before and after each delivery step.

Verify both server and web import @patchboard/jazz-schema/canvas-adoption-nested-tail via realpath of this exact candidate checkout, not the old shared dependencies. Reused installed external dependencies are not clean install. Only integrator runs build/tests and Git commands. #225 remains downstream of #224 until #224 qualified and merged, then retarget to main and require fresh hosted qualification. Record actual observed heads/bases/check counts in acceptance report, never infer from a packet.

References: [#224](https://github.com/drunkod/dim0/pull/224), [#225](https://github.com/drunkod/dim0/pull/225), [Wave99](../wave99/acceptance.md), [topic delivery](../wave100-topic/delivery-contract.md).
