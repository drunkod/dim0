# Wave 62 02-topic-schema
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/9791cef6a4076f82cef1c209c50873365df9a6fe
Add only topicSubscriptions canonical table and deny all browser direct access in guest and private profiles. Columns pinned: accountId UUID, subscriptionId original string, topic/rawDescription string, created/updated epoch float; index accountId. Primary row ID deterministic from account and normalized client UID. Integrator runs existing Jazz generator and additive migration creation/check; workers must not generate. Prior schema pattern https://github.com/drunkod/dim0/blob/9791cef6/integrations/patchboard/packages/jazz-schema/schema.ts .
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/schema.ts output/integrations/patchboard/packages/jazz-schema/schema.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/schema.ts
/bin/mkdir -p output/integrations/patchboard/packages/jazz-schema
/bin/cp expected/integrations/patchboard/packages/jazz-schema/private-permissions.ts output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/usr/bin/cmp expected/integrations/patchboard/packages/jazz-schema/private-permissions.ts output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
/usr/bin/shasum -a 256 output/integrations/patchboard/packages/jazz-schema/private-permissions.ts
