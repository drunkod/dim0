# Wave53 exact corrective packet 14
Issues https://github.com/drunkod/dim0/issues/117 https://github.com/drunkod/dim0/issues/81 https://github.com/drunkod/dim0/issues/133
Follow the Wave51 combined runner pattern at https://github.com/drunkod/dim0/blob/4c8dd579abb40c185d48485859ea6f087928c62b/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
Run each of the four Wave53 journeys even if another fails; collect sanitized exceptions and fail final combined assertion if any journey failed. No weakening, retries of mutation, or swallowed final failure. Remove disposable scripted provider route on global proof cleanup so subsequent selection proof is independent. Exact architect-authored bytes. Execute only the following literal commands and stop. No other changes, builds, tests, commits or pushes.
/bin/mkdir -p "output/integrations/patchboard/apps/web/test"
/bin/cp "expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs" "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs" "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs"
/bin/mkdir -p "output/integrations/patchboard/apps/web/test/helpers"
/bin/cp "expected/integrations/patchboard/apps/web/test/helpers/global-chat-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/global-chat-proof.mjs"
/usr/bin/cmp "expected/integrations/patchboard/apps/web/test/helpers/global-chat-proof.mjs" "output/integrations/patchboard/apps/web/test/helpers/global-chat-proof.mjs"
/usr/bin/shasum -a 256 "output/integrations/patchboard/apps/web/test/helpers/global-chat-proof.mjs"
