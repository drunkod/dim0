# Wave 112: real scanned OCR readiness

Issue [#124](https://github.com/drunkod/dim0/issues/124), [Wave111 acceptance](../wave111/acceptance.md).
The two-page raster-only PDF generator and disabled unconfigured upload gate already exist
in [pdf-document-proof.mjs](../../../integrations/patchboard/apps/web/test/helpers/pdf-document-proof.mjs)
and [wave111-ocr-readiness-proof.mjs](../../../integrations/patchboard/apps/web/test/helpers/wave111-ocr-readiness-proof.mjs).

Authorized provider configuration is checked by presence of either supported key variable,
never by printing its value. No provider credential is copied into packets, logs, source,
or test artifacts. If neither key exists, record `blocked-no-configured-parser`, reuse the
existing raster readiness proof in the combined run and do not claim scanned OCR success.

If configured and authorized, the independent real provider journey is:
```sh
cd integrations/patchboard/apps/web
node test/native-persistent-text-catalog-proof.mjs --narrow-chrome --pdf-document --helium
```
Run without the Wave111 controlled upstream preload. Verify the actual raster-only source,
ordered OCR text, canonical document ID and version, page-two chunk and native/independent
read-only MCP equality after reload. Fail on provider errors or mismatched citations.
The controlled upstream and scripted model acceptance remain separately labeled; they are
not proof of real OCR or live inference.
