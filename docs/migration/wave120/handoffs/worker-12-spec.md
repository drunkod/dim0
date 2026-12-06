# Wave120 exact corrective packet 12
Pinned base: 18ac23f8af0439c05f8f8c82016c33fa317678d1. Issue https://github.com/drunkod/dim0/issues/119
Central source review: the old turn could reread replacement chat state after its asynchronous persist. Capture savedUid/messages synchronously before persist (which already captures the same state on entry), use only that immutable snapshot for all subsequent turn-end work. Existing pre-persist origin fence remains. No UI, transport or consent changes; requalify the combined installed run on the final production bytes.
Architect-owned final bytes and hashes. Execute exactly these literal copy commands in isolated output directory:
cp /Users/test/work/wave120-local-fetch-transcript-batch/worker-12/expected/webui/src/features/agent/local/use-local-submit-prompt.ts webui/src/features/agent/local/use-local-submit-prompt.ts
Then stop. Do not execute other commands, tests, builds, git, or agents; do not modify any other file. No independent design or edits. Report copy errors exactly.
