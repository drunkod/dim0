# Wave65 03-stateless-original-generation
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/b4ecd5ad5f9cbdf3dc68a84fdf291f144cb00767
Prior acceptance https://github.com/drunkod/dim0/blob/b4ecd5ad/docs/migration/wave64/acceptance.md
Original newsletter API https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/subscriptions.py
Reuse original Python TopicSetup, collector, synthesizer, config.yml and exact prompts with opt-in stateless=True, no legacy Qdrant construction (old default behavior unchanged). New private FastAPI service validates configured token and original model/search keys; uses transient Subscription/Newsfeed values and returns article, original URL annotations and tracker. Never reads/writes legacy records. Node fixed operator endpoint/token only, strict bounded response, timeout, original provider quota 429, no browser key or arbitrary URL. Unconfigured service visibly unavailable. Deployment requires separate original Python 3.13 environment and provider configuration; do not install dependencies or call paid providers in worker.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/backend/topix/agents/newsfeed
/bin/cp expected/backend/topix/agents/newsfeed/pipeline.py output/backend/topix/agents/newsfeed/pipeline.py
/usr/bin/cmp expected/backend/topix/agents/newsfeed/pipeline.py output/backend/topix/agents/newsfeed/pipeline.py
/usr/bin/shasum -a 256 output/backend/topix/agents/newsfeed/pipeline.py
/bin/mkdir -p output/backend/topix/agents/newsfeed
/bin/cp expected/backend/topix/agents/newsfeed/jazz_service.py output/backend/topix/agents/newsfeed/jazz_service.py
/usr/bin/cmp expected/backend/topix/agents/newsfeed/jazz_service.py output/backend/topix/agents/newsfeed/jazz_service.py
/usr/bin/shasum -a 256 output/backend/topix/agents/newsfeed/jazz_service.py
/bin/mkdir -p output/integrations/patchboard/apps/server/src
/bin/cp expected/integrations/patchboard/apps/server/src/newsletter-provider.ts output/integrations/patchboard/apps/server/src/newsletter-provider.ts
/usr/bin/cmp expected/integrations/patchboard/apps/server/src/newsletter-provider.ts output/integrations/patchboard/apps/server/src/newsletter-provider.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/src/newsletter-provider.ts
