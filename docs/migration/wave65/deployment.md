# Optional original newsletter generation service

Jazz is the sole business-data authority. The original Python newsletter pipeline is used only as a stateless generation provider; the normal legacy API and its databases are not required. The server persists a unique reservation before calling the provider, then commits only against the unchanged parent topic and pending issue.

## Operator setup

Use the original backend's installed Python >=3.13 environment and dependencies (backend/pyproject.toml). Set a shared secret in the operator-managed PATCHBOARD_NEWSFEED_PIPELINE_TOKEN environment variable on both services; do not put it in source, frontend configuration or logs. Configure the original model and search provider credentials (default pipeline uses the configured OpenAI models and Linkup; optional PATCHBOARD_NEWSFEED_CONFIG points to the original YAML override).

From backend, launch the private adapter:

```sh
python -m uvicorn topix.agents.newsfeed.jazz_service:app --host 127.0.0.1 --port 8765
```

Set PATCHBOARD_NEWSFEED_PIPELINE_URL=http://127.0.0.1:8765 and the matching token in the Jazz server operator environment. A remote operator endpoint must use HTTPS. The URL must be a root origin, not user-supplied. GET /capabilities uses configured availability without a paid generation call. POST /generate receives only topic, prior source URL/title history and tracker; never a legacy account or database identifier.

Without a configured reachable provider, generation is unavailable or records an explicit failed issue; no fabricated completed issue. A provider quota response remains HTTP 429 on the original failed request. Replay of a failed/pending/deleted reservation never calls the provider again. After an interrupted reservation, delete the pending issue and create a fresh one deliberately. Existing ready issues can still be read, edited and deleted.

Live provider and Python adapter runtime qualification are separate from controlled HTTP-port tests; the MacBook lacks the required Python 3.13 backend environment. No paid calls or provider credentials were requested or used for this wave.
