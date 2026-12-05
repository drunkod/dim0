# Wave96 exact preflight correction
Issue https://github.com/drunkod/dim0/issues/81. Base 0ee03dafb5d65bb2d10846abd8c22776d0100221. Original worker-08 hash pinned. Correct the architect's generated unterminated string literal in JSON output; use chr(10), preserve every preflight gate. AST parsed centrally. Exact copy only:
cp /Users/test/work/wave96-jz9dbw5u/worker-11/expected/docs/migration/wave96/original-preflight.py docs/migration/wave96/original-preflight.py
Stop. No independent editing, architecture, git, tests, builds, dependencies or agents.
