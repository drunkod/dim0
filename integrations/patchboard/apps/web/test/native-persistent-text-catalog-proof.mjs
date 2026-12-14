import {selectionActionProof} from "./helpers/selection-action-proof.mjs";
import {pdfDocumentProof} from "./helpers/pdf-document-proof.mjs";
import {runOfflineNoteConflictProof} from "./helpers/offline-note-conflict-proof.mjs";
import {assetPickerProof} from "./helpers/asset-picker-proof.mjs";
import {noteRevisionProof} from "./helpers/note-revision-proof.mjs";
import {emptyFolderRevisionProof} from "./helpers/empty-folder-revision-proof.mjs";
import {nestedRevisionProof} from "./helpers/wave74-nested-revision-proof.mjs";
import {managedModelProof} from "./helpers/wave75-managed-model-proof.mjs";
import {managedDenialProof} from "./helpers/wave76-managed-denial-proof.mjs";
import {managedRestartProof} from "./helpers/wave78-managed-restart-proof.mjs";
import {serviceRunProof} from "./helpers/wave79-service-run-proof.mjs";
import {observationModeProof} from "./helpers/wave80-observation-mode-proof.mjs";
import {activityUiProof} from "./helpers/wave81-activity-ui-proof.mjs";
import {modelSettingsParityProof} from "./helpers/model-settings-parity-proof.mjs";
import {topicSubscriptionProof} from "./helpers/topic-subscription-proof.mjs";
import {topicMutationProof} from "./helpers/topic-mutation-proof.mjs";
import {newsletterProof,startNewsletterFixture} from "./helpers/wave65-newsletter-proof.mjs";
import {newsletterActionsProof} from "./helpers/wave66-newsletter-actions-proof.mjs";
import {wave67BillingProof} from "./helpers/wave67-billing-proof.mjs";
import {quotaToolbarProof} from "./helpers/wave72-quota-toolbar-proof.mjs";
import {wave68ReauthProof} from "./helpers/wave68-reauth-proof.mjs";
import {globalServicesProof} from "./helpers/wave64-global-services-proof.mjs";
import {attachedTraceProof} from "./helpers/wave64-attached-trace-proof.mjs";
import {wave52InvitationProof} from "./helpers/wave52-invitation-proof.mjs";
import {wave53VisibilityProof} from "./helpers/wave53-visibility-proof.mjs";
import {wave55GlobalEditProof} from "./helpers/wave55-global-edit-proof.mjs";
import {wave58GlobalDocumentProof} from "./helpers/wave58-global-document-proof.mjs";
import {wave56GlobalSearchProof} from "./helpers/wave56-global-search-proof.mjs";
import {wave53SelectionProof} from "./helpers/wave53-selection-proof.mjs";
import {profileCutoverProof,profileSessionSwitchProof} from "./helpers/profile-cutover-proof.mjs";
import {canvasLayoutGeometryProof} from "./helpers/canvas-layout-geometry-proof.mjs";
import {presentationCameraProof} from "./helpers/presentation-camera-proof.mjs";
import {canvasGenerationProof} from "./helpers/canvas-generation-proof.mjs";
import {canvasContainmentProof} from "./helpers/canvas-containment-proof.mjs";
import {canvasCaptionArrivalProof} from "./helpers/canvas-caption-arrival-proof.mjs";
import {canvasViewerOrderProof} from "./helpers/canvas-viewer-order-proof.mjs";
import {canvasCaptionEditProof} from "./helpers/canvas-caption-edit-proof.mjs";
import {canvasCaptionExportProof} from "./helpers/canvas-caption-export-proof.mjs";
import {canvasOverviewEdgesProof} from "./helpers/canvas-overview-edges-proof.mjs";
import {viewportVisionProof} from "./helpers/viewport-vision-proof.mjs";
import {imageAssetProof} from "./helpers/image-asset-proof.mjs";
import {boardDeletionProof} from "./helpers/board-deletion-proof.mjs";
import {boardTitleProof} from "./helpers/board-title-proof.mjs";
/** Persistent HTTPS Owner catalog rehearsal: normal private origin, non-temp store, no QA flags. */
import assert from "node:assert/strict";
import {randomUUID,randomBytes,createHash} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StreamableHTTPClientTransport,StreamableHTTPError} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {readFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {createServer as createHttpsServer} from "node:https";
import {createServer as createHttpServer} from "node:http";
import {nativeTypedDataProof} from "./helpers/native-typed-data-proof.mjs";
import {request as httpRequest} from "node:http";
import {getCACertificates,setDefaultCACertificates} from "node:tls";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {mkdtemp,mkdir,rm,writeFile,cp,access} from "node:fs/promises";
import {homedir,tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createJazz,sqlite} from "jazz-tools/backend";
import {app} from "@patchboard/jazz-schema";
import permissions from "@patchboard/jazz-schema/private.permissions.json" with {type:"json"};
import {chromium,expect} from "@playwright/test";
import {uiRegressionProof} from "./helpers/ui-regression-proof.mjs";
import {navigateStyled} from "./helpers/styled-navigation.mjs";
import {canvasPageTransportProof} from "./helpers/canvas-page-transport-proof.mjs";
import {scopedCanvasDiscoveryProof} from "./helpers/scoped-canvas-discovery-proof.mjs";
import {threadRetryProof} from "./helpers/thread-retry-proof.mjs";
import {globalChatProof} from "./helpers/global-chat-proof.mjs";
import {wave51GlobalProof} from "./helpers/wave51-global-proof.mjs";
import {wave51ResponseActionsProof} from "./helpers/wave51-response-actions-proof.mjs";
import {wave50WidgetJourney} from "./helpers/wave50-widget-journey.mjs";
import {canvasPaginationProof} from "./helpers/canvas-pagination-proof.mjs";
import {answerDiagramFollowupProof} from "./helpers/answer-diagram-followup-proof.mjs";
import {selectionDrawProof} from "./helpers/selection-draw-proof.mjs";
import {nativeTradingAttachmentProof} from "./helpers/native-trading-attachment-proof.mjs";
import {nativePreviewProof} from "./helpers/native-preview-proof.mjs";
import {nativeAssistantProof} from "./helpers/native-assistant-proof.mjs";
import {runPassiveNoteProof} from "./helpers/passive-note-proof.mjs";
import {miniAppLifecycleProof} from "./helpers/mini-app-lifecycle-proof.mjs";
import {folderLifecycleProof} from "./helpers/folder-lifecycle-proof.mjs";
import {compactAssistantProof} from "./helpers/compact-assistant-proof.mjs";
import {nativeMemoryProof} from "./helpers/native-memory-proof.mjs";
import {nativeCodeProof} from "./helpers/native-code-proof.mjs";
import {localSheetImageProof} from "./helpers/local-sheet-image-proof.mjs";
import {localBoardAdoptionProof} from "./helpers/local-board-adoption-proof.mjs";
import {emptyFolderAdoptionProof} from "./helpers/empty-folder-adoption-proof.mjs";
import {mixedTwoNoteAdoptionProof} from "./helpers/mixed-two-note-adoption-proof.mjs";
import {mixedAdoptionProof} from "./helpers/mixed-adoption-proof.mjs";
import {imageAdoptionProof} from "./helpers/image-adoption-proof.mjs";
import {documentAdoptionProof} from "./helpers/document-adoption-proof.mjs";
import {sharedMiniAppStateProof} from "./helpers/shared-mini-app-state-proof.mjs";
import {sprintWorkspaceProof} from "./helpers/sprint-workspace-proof.mjs";
import {pwaProof} from "./helpers/pwa-proof.mjs";
import {offlineSizeProof} from "./helpers/offline-size-proof.mjs";
import {fourChildAdoptionProof} from "./helpers/wave83-four-child-adoption-proof.mjs";
import {offlineTitleProof} from "./helpers/wave83-offline-title-proof.mjs";
import {multiFolderAdoptionProof} from "./helpers/wave84-multi-folder-adoption-proof.mjs";
import {offlineTitleBodyProof} from "./helpers/wave84-offline-title-body-proof.mjs";
import {nestedFolderHierarchyAdoptionProof} from "./helpers/wave85-nested-hierarchy-adoption-proof.mjs";
import {offlineConflictResolutionProof} from "./helpers/wave85-offline-conflict-proof.mjs";
import {nestedFolderTitleAdoptionProof} from "./helpers/wave86-nested-title-adoption-proof.mjs";
import {offlineGeometryConflictResolutionProof} from "./helpers/wave86-offline-geometry-conflict-proof.mjs";
import {siblingFolderMoveAdoptionProof} from "./helpers/wave87-sibling-move-adoption-proof.mjs";
import {offlineTitleChainProof} from "./helpers/wave87-offline-title-chain-proof.mjs";
import {manualFolderMoveAdoptionProof} from "./helpers/wave88-manual-move-adoption-proof.mjs";
import {offlineTitleChainConflictProof} from "./helpers/wave88-offline-chain-conflict-proof.mjs";
import {multiRootManualMoveAdoptionProof} from "./helpers/wave89-multi-root-move-proof.mjs";
import {offlineOrderedSequenceProof} from "./helpers/wave89-ordered-sequence-proof.mjs";
import {offlineMixedSequenceProof} from "./helpers/wave92-mixed-sequence-proof.mjs";
import {offlineMixedApplyProof} from "./helpers/wave93-mixed-apply-proof.mjs";
import {boardFullChatProof} from "./helpers/wave93-board-full-chat-proof.mjs";
import {offlineMixedSizeProof} from "./helpers/wave94-mixed-size-proof.mjs";
import {externalActivityProof} from "./helpers/wave94-external-activity-proof.mjs";
import {openNestedReader} from "./helpers/wave94-nested-reader.mjs";
import {offlineBodyPositionProof} from "./helpers/wave95-body-position-proof.mjs";
import {nativeWebResultProof} from "./helpers/wave95-web-result-proof.mjs";
import {openWebResultReader} from "./helpers/wave95-web-result-reader.mjs";
import {offlineBodyResizeProof} from "./helpers/wave96-body-resize-proof.mjs";
import {offlineMoveResizeProof} from "./helpers/wave97-move-resize-proof.mjs";
import {offlineTripleProof} from "./helpers/wave98-triple-proof.mjs";
import {offlineCrossNoteProof} from "./helpers/wave99-cross-note-proof.mjs";
import {externalOverlapProof} from "./helpers/wave99-external-overlap-proof.mjs";
import {externalRevokeProof} from "./helpers/wave100-revoke-proof.mjs";
import {folderGeometryProof} from "./helpers/wave101-folder-geometry-proof.mjs";
import {folderPairProof} from "./helpers/wave102-folder-pair-proof.mjs";
import {legacyAuthorityAudit} from "./helpers/wave110-authority-audit.mjs";
import {wave111PdfUploadProof} from "./helpers/wave111-pdf-upload-proof.mjs";
import {wave111PdfCitationProof} from "./helpers/wave111-pdf-citation-proof.mjs";
import {wave111LocalDocumentProof} from "./helpers/wave111-local-document-proof.mjs";
import {wave113LocalExecutionProof} from "./helpers/wave113-local-execution-proof.mjs";
import {wave115LocalConfiguredSearchProof} from "./helpers/wave115-local-configured-search-proof.mjs";
import {wave116LocalPdfProof} from "./helpers/wave116-local-pdf-proof.mjs";
import {wave117PagedPdfAdoptionProof} from "./helpers/wave117-paged-pdf-adoption-proof.mjs";
import {wave118TranscriptAuthority} from "./helpers/wave118-transcript-authority.mjs";
import {wave119TwoConversationAdoptionProof} from "./helpers/wave119-two-conversation-adoption-proof.mjs";
import {wave119TranscriptAuthority} from "./helpers/wave119-transcript-authority.mjs";
import {wave120LocalFetchProof} from "./helpers/wave120-local-fetch-proof.mjs";
import {wave120ThreeConversationAdoptionProof} from "./helpers/wave120-three-conversation-adoption-proof.mjs";
import {wave120TranscriptAuthority} from "./helpers/wave120-transcript-authority.mjs";
import {wave121LocalCodeProof} from "./helpers/wave121-local-code-proof.mjs";
import {wave121FolderPdfAdoptionProof} from "./helpers/wave121-folder-pdf-adoption-proof.mjs";
import {wave123LocalPreviewProof} from "./helpers/wave123-local-preview-proof.mjs";
import {wave123FolderPdfBodyProof} from "./helpers/wave123-folder-pdf-body-proof.mjs";
import {wave124FolderPdfTextProof} from "./helpers/wave124-folder-pdf-text-proof.mjs";
import {wave124OfflineSheetPageProof} from "./helpers/wave124-offline-sheet-page-proof.mjs";
import {wave125OfflineSheetPageProof} from "./helpers/wave125-offline-sheet-page-proof.mjs";
import {wave125FolderPdfTextProof} from "./helpers/wave125-folder-pdf-text-proof.mjs";
import {wave136NestedLinkedAdoptionProof} from "./helpers/wave136-nested-linked-adoption-proof.mjs";
import {wave135LinkedTwoNoteAdoptionProof} from "./helpers/wave135-linked-two-note-adoption-proof.mjs";
import {wave134MultiConnectorAdoptionProof} from "./helpers/wave134-multi-connector-adoption-proof.mjs";
import {wave133LinkedFolderAdoptionProof} from "./helpers/wave133-linked-folder-adoption-proof.mjs";
import {wave132LinkedBoardAdoptionProof} from "./helpers/wave132-linked-board-adoption-proof.mjs";
import {wave131SheetTreeAdoptionProof} from "./helpers/wave131-sheet-tree-adoption-proof.mjs";
import {wave130SiblingSheetAdoptionProof} from "./helpers/wave130-sibling-sheet-adoption-proof.mjs";
import {wave129NestedSheetAdoptionProof} from "./helpers/wave129-nested-sheet-adoption-proof.mjs";
import {wave128SheetSubpageAdoptionProof} from "./helpers/wave128-sheet-subpage-adoption-proof.mjs";
import {wave126OfflineSheetPageProof} from "./helpers/wave126-offline-sheet-page-proof.mjs";
import {wave126FolderPdfTextProof} from "./helpers/wave126-folder-pdf-text-proof.mjs";
import {folderPairTripleProof} from "./helpers/wave116-folder-pair-triple-proof.mjs";
import {wave111OcrReadinessProof} from "./helpers/wave111-ocr-readiness-proof.mjs";
import {folderCaptionResizeProof} from "./helpers/wave111-folder-caption-resize-proof.mjs";
import {folderCaptionMoveProof} from "./helpers/wave110-folder-caption-move-proof.mjs";
import {wave110TradingProof} from "./helpers/wave110-trading-proof.mjs";
import {folderBodyMoveProof} from "./helpers/wave103-folder-body-move-proof.mjs";
import {folderBodyResizeProof} from "./helpers/wave104-folder-body-resize-proof.mjs";
import {folderTripleProof} from "./helpers/wave105-folder-triple-proof.mjs";
import {folderCaptionTripleProof} from "./helpers/wave114-folder-caption-triple-proof.mjs";
import {threeConnectorProof} from "./helpers/wave105-three-connector-proof.mjs";
import {nestedMoveAdoptionProof} from "./helpers/wave106-nested-move-proof.mjs";
import {folderAccessRecoveryProof} from "./helpers/wave106-access-recovery-proof.mjs";
import {twoNestedMoveAdoptionProof} from "./helpers/wave107-two-nested-move-proof.mjs";
import {rootAccessRecoveryProof} from "./helpers/wave107-root-access-recovery-proof.mjs";
import {boardAuthorityProof} from "./helpers/wave108-board-authority-proof.mjs";
import {nestedCaptionAdoptionProof} from "./helpers/wave108-nested-caption-proof.mjs";
import {wave103ProviderReadiness} from "./helpers/wave103-provider-readiness.mjs";
import {crossAdapterRestoreProof} from "./helpers/wave101-cross-adapter-restore.mjs";
import {nativeCodeResultProof} from "./helpers/wave98-code-result-proof.mjs";
import {openCodeResultReader} from "./helpers/wave98-code-result-reader.mjs";
import {offlinePositionProof} from "./helpers/offline-position-proof.mjs";
import {offlineMarkdownEditProof} from "./helpers/offline-markdown-edit-proof.mjs";
import {offlineImageReaderProof} from "./helpers/offline-image-reader-proof.mjs";
import {offlineBoardReaderProof} from "./helpers/offline-board-reader-proof.mjs";
import {runnableFormatProof} from "./helpers/runnable-format-proof.mjs";
import {assistantContextCompactionProof} from "./helpers/assistant-context-compaction-proof.mjs";
import {sheetEntityDeletionProof} from "./helpers/sheet-entity-deletion-proof.mjs";
import {sheetSubtreeInterfacesProof} from "./helpers/sheet-subtree-interfaces-proof.mjs";
import {nestedSheetProof} from "./helpers/nested-sheet-proof.mjs";
import {runOfflineNoteProof} from "./helpers/offline-note-proof.mjs";
import {createBrowserDiagnostics,safeRequestPath,safeException} from "./helpers/browser-diagnostics.mjs";

const restoreRehearsal=process.argv.includes("--restore");
const presentation=process.argv.includes("--presentation");
const narrowChrome=process.argv.includes("--narrow-chrome");
const passiveNote=process.argv.includes("--passive-note");
const sharedMiniAppState=process.argv.includes("--shared-mini-app-state");
const offlineNoteConflict=process.argv.includes("--offline-note-conflict");
const offlineNote=process.argv.includes("--offline-note")||offlineNoteConflict;
const threadRetry=process.argv.includes("--thread-retry");
const wave50Closeout=process.argv.includes("--wave50-closeout");
const wave51Closeout=process.argv.includes("--wave51-closeout");
const wave51GlobalOnly=process.argv.includes("--wave51-global-only");
const wave64Attached=process.argv.includes("--wave64-attached-trace")||process.argv.includes("--wave64-combined");
const wave66Newsletter=process.argv.includes("--wave66-newsletter-actions");
const wave75Managed=process.argv.includes("--wave75-managed-model");
const wave76Denial=process.argv.includes("--wave76-managed-denial");
const wave78Restart=process.argv.includes("--wave78-managed-restart");
const wave79ServiceRun=process.argv.includes("--wave79-service-run");
const wave80Observation=process.argv.includes("--wave80-observation");
const wave81Activity=process.argv.includes("--wave81-activity");
const wave83Continuity=process.argv.includes("--wave83-local-continuity");
const wave84Continuity=process.argv.includes("--wave84-local-continuity");
const wave85Continuity=process.argv.includes("--wave85-local-continuity");
const wave86Continuity=process.argv.includes("--wave86-local-continuity");
const wave87Continuity=process.argv.includes("--wave87-local-continuity");
const wave88Continuity=process.argv.includes("--wave88-local-continuity");
const wave90AccountSwitch=process.argv.includes("--wave90-account-switch-only");
const wave90DowngradeGeometry=process.argv.includes("--wave90-downgrade-geometry");
const wave91IndependentAdoption=process.argv.includes("--wave91-independent-adoption");
const wave92MixedSequence=process.argv.includes("--wave92-mixed-sequence");
const wave93All=process.argv.includes("--wave93-closeout");
const wave93Apply=wave93All||process.argv.includes("--wave93-mixed-apply");
const wave93Adoption=wave93All||process.argv.includes("--wave93-two-child-adoption");
const wave93FullChat=wave93All||process.argv.includes("--wave93-full-chat");
const wave93=wave93Apply||wave93Adoption||wave93FullChat;
const wave94All=process.argv.includes("--wave94-closeout");
const wave94Size=wave94All||process.argv.includes("--wave94-mixed-size");
const wave94Activity=wave94All||process.argv.includes("--wave94-external-activity");
const wave94Revision=wave94All||process.argv.includes("--wave94-nested-revision");
const wave94=wave94Size||wave94Activity||wave94Revision;
const wave95All=process.argv.includes("--wave95-closeout");
const wave95Body=wave95All||process.argv.includes("--wave95-body-position");
const wave95Web=wave95All||process.argv.includes("--wave95-web-result");
const wave95=wave95Body||wave95Web;
const wave96Body=process.argv.includes("--wave96-body-resize");
const wave97All=process.argv.includes("--wave97-closeout");
const wave97Geometry=wave97All||process.argv.includes("--wave97-move-resize");
const wave97Adoption=wave97All||process.argv.includes("--wave97-three-child-adoption");
const wave97=wave97Geometry||wave97Adoption;
const wave98All=process.argv.includes("--wave98-closeout");
const wave98Triple=wave98All||process.argv.includes("--wave98-triple");
const wave98Code=wave98All||process.argv.includes("--wave98-code-result");
const wave98=wave98Triple||wave98Code;
const wave120=process.argv.includes("--wave120-local-fetch-transcript-batch");
const wave121=process.argv.includes("--wave121-local-code-folder-pdf");
const wave123=process.argv.includes("--wave123-browser-qualification");
const wave136=process.argv.includes("--wave136-nested-linked-adoption");
const wave135=process.argv.includes("--wave135-linked-two-note-adoption");
const wave134=process.argv.includes("--wave134-multi-connector-adoption");
const wave133=process.argv.includes("--wave133-linked-folder-adoption");
const wave132=process.argv.includes("--wave132-linked-board-adoption");
const wave131=process.argv.includes("--wave131-sheet-tree-adoption");
const wave130=process.argv.includes("--wave130-sibling-sheet-adoption");
const wave129=process.argv.includes("--wave129-nested-sheet-adoption");
const wave128=process.argv.includes("--wave128-sheet-subpage-adoption");
const wave127=process.argv.includes("--wave127-atomic-sheet");
const wave126=process.argv.includes("--wave126-multi-pdf-nested-sheet");
const wave125=process.argv.includes("--wave125-sheet-recovery-two-note-pdf");
const wave124=process.argv.includes("--wave124-folder-pdf-text-sheet-page");
const wave119=wave136||wave135||wave134||wave133||wave132||wave131||wave130||wave129||wave128||wave127||wave126||wave125||wave124||wave123||wave121||wave120||process.argv.includes("--wave119-two-conversation-adoption");
const wave118=wave119||process.argv.includes("--wave118-private-transcript-adoption");
const wave117=wave118||process.argv.includes("--wave117-paged-pdf-adoption");
const wave116=process.argv.includes("--wave116-local-pdf-folder-pair");
const wave115=process.argv.includes("--wave115-local-search");
const wave114=process.argv.includes("--wave114-folder-caption-triple");
const wave113=process.argv.includes("--wave113-closeout");
const wave112=process.argv.includes("--wave112-closeout");
const wave112Observe=process.argv.includes("--wave112-observe-local");
const wave111=wave112||wave112Observe||process.argv.includes("--wave111-closeout");
const wave110All=process.argv.includes("--wave110-closeout");
const wave110Caption=wave110All||process.argv.includes("--wave110-caption-move");
const wave110Trading=wave110All||process.argv.includes("--wave110-trading")||process.argv.includes("--wave110-authority");
const wave110Audit=wave110All||process.argv.includes("--wave110-authority");
const wave110=wave110Caption||wave110Trading||wave110Audit;
const wave109All=process.argv.includes("--wave109-closeout");
const wave109Image=wave109All||process.argv.includes("--wave109-image-authority");
const wave109Profile=wave109All||process.argv.includes("--wave109-profile-authority");
const wave109=wave109Image||wave109Profile;
const wave108All=process.argv.includes("--wave108-closeout");
const wave108Chat=wave108All||process.argv.includes("--wave108-chat-authority");
const wave108Nested=wave108All||process.argv.includes("--wave108-nested-caption");
const wave108=wave108Chat||wave108Nested;
const wave107All=process.argv.includes("--wave107-closeout");
const wave107Nested=wave107All||process.argv.includes("--wave107-two-nested");
const wave107Access=wave107All||process.argv.includes("--wave107-root-access");
const wave107=wave107Nested||wave107Access;
const wave106All=process.argv.includes("--wave106-closeout");
const wave106Nested=wave106All||process.argv.includes("--wave106-nested-move");
const wave106Access=wave106All||process.argv.includes("--wave106-access-recovery");
const wave106=wave106Nested||wave106Access;
const wave105All=process.argv.includes("--wave105-closeout");
const wave105Triple=wave105All||process.argv.includes("--wave105-folder-triple");
const wave105Links=wave105All||process.argv.includes("--wave105-three-connectors");
const wave105=wave105Triple||wave105Links;
const wave104All=process.argv.includes("--wave104-closeout");
const wave104Size=wave104All||process.argv.includes("--wave104-folder-body-resize");
const wave104Caption=wave104All||process.argv.includes("--wave104-moved-captions");
const wave104=wave104Size||wave104Caption;
const wave103All=process.argv.includes("--wave103-closeout");
const wave103BodyMove=wave103All||process.argv.includes("--wave103-folder-body-move");
const wave103Provider=wave103All||process.argv.includes("--wave103-provider-readiness");
const wave103=wave103BodyMove||wave103Provider;
const wave102All=process.argv.includes("--wave102-closeout");
const wave102Folder=wave102All||process.argv.includes("--wave102-folder-pair");
const wave102Adoption=wave102All||process.argv.includes("--wave102-moved-bodies");
const wave102=wave102Folder||wave102Adoption;
const wave101All=process.argv.includes("--wave101-closeout");
const wave101Folder=wave101All||process.argv.includes("--wave101-folder-geometry");
const wave101Revision=wave101All||process.argv.includes("--wave101-cross-restore");
const wave101=wave101Folder||wave101Revision;
const wave100Revoke=process.argv.includes("--wave100-activity-revoke");
const wave99All=process.argv.includes("--wave99-closeout");
const wave99Adoption=wave99All||process.argv.includes("--wave99-move-body");
const wave99Recovery=wave99All||process.argv.includes("--wave99-cross-note");
const wave99Activity=wave99All||process.argv.includes("--wave99-overlap");
const wave99=wave99Adoption||wave99Recovery||wave99Activity;
const wave89Continuity=wave117||wave116||wave115||wave114||wave113||wave111||wave110||wave109||wave108||wave107||wave106||wave105||wave104||wave103||wave102||wave101||wave99||wave98||wave97||wave96Body||process.argv.includes("--wave89-local-continuity")||wave90AccountSwitch||wave90DowngradeGeometry||wave91IndependentAdoption||wave92MixedSequence||wave93||wave94||wave95;
const wave67Billing=process.argv.includes("--wave67-billing");
const wave72QuotaToolbar=process.argv.includes("--wave72-quota-toolbar");
const wave68Reauth=process.argv.includes("--wave68-reauth");
const globalChat=wave68Reauth||wave66Newsletter||wave64Attached||wave51GlobalOnly||wave51Closeout||wave50Closeout||process.argv.includes("--wave50-global")||process.argv.includes("--wave53-closeout");
const rowEditing=process.argv.includes("--row-editing");
const assistant=process.argv.includes("--assistant");
const uiRegressions=process.argv.includes("--ui-regressions");
const typedAssistant=process.argv.includes("--assistant-typed-qa");
const captionExport=process.argv.includes("--canvas-caption-export");
const helium=(captionExport||wave110Audit||wave120||uiRegressions||assistant||typedAssistant||passiveNote||narrowChrome||rowEditing||sharedMiniAppState)&&process.argv.includes("--helium");
const persistentMcp=process.argv.includes("--persistent-mcp");
const filteredSharing=process.argv.includes("--filtered-sharing");
const patchboard=resolve(fileURLToPath(new URL("../../../",import.meta.url)));
const webui=resolve(patchboard,"../../webui");
const root=await mkdtemp(typedAssistant?join(tmpdir(),"patchboard-private-ci-"):join(homedir(),".dim0-persistent-catalog-rehearsal-"));
let storeRoot=root;
if(restoreRehearsal){storeRoot=join(root,"original");await mkdir(storeRoot,{mode:0o700});}
const evidence=process.env.DIM0_PERSISTENT_CATALOG_EVIDENCE ? resolve(process.env.DIM0_PERSISTENT_CATALOG_EVIDENCE) : await mkdtemp(join(tmpdir(),"dim0-persistent-catalog-evidence-"));
await mkdir(evidence,{recursive:true,mode:0o700});
const diagnostics=await createBrowserDiagnostics(join(evidence,"diagnostics"));
const freePort=()=>new Promise((yes,no)=>{
  const s=createServer().once("error",no);
  s.listen(0,"127.0.0.1",()=>{const port=s.address().port;s.close(()=>yes(port));});
});
const uiPort=await freePort();let backendPort=await freePort();while(uiPort===backendPort)backendPort=await freePort();
let tlsPort=await freePort();while([uiPort,backendPort].includes(tlsPort))tlsPort=await freePort();
const hostname=typedAssistant?"localhost":"dim0-persistent.localhost",origin=(typedAssistant?"http://":"https://")+hostname+":"+tlsPort;
let legacyPort=await freePort();while([uiPort,backendPort,tlsPort].includes(legacyPort))legacyPort=await freePort();
const legacyOrigin="http://127.0.0.1:"+legacyPort;
const audit=wave110Audit||wave111||wave113||wave114||wave115||wave116||wave117?legacyAuthorityAudit({origin,legacyOrigin,phase:()=>stage,
  ...(wave136||wave135||wave134||wave133||wave132||wave131||wave130||wave129||wave128?{requiredRoutes:["POST boards","GET boards","GET canvas"]}:wave127?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child"]}:(wave126||wave125||wave124)?{requiredRoutes:["POST boards","GET boards","GET canvas","POST canvas/patch","POST canvas/create-sheet-child","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave123?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave121?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-code","POST assistant-code","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads"]}:wave120?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-web","POST assistant-web","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave117?{requiredRoutes:["POST boards","GET boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","GET assistant/threads","POST assistant/threads"]}:wave116?{requiredRoutes:["POST boards","GET canvas","GET assistant-local-document-parser","POST assistant-local-document-parser","POST canvas/format","POST canvas/patch"]}:wave115?{requiredRoutes:["POST boards","GET canvas","GET assistant-web","POST assistant-web"]}:wave114?{requiredRoutes:["POST boards","GET canvas","POST canvas/format","POST canvas/patch"]}:wave113?{requiredRoutes:["POST boards","GET canvas","POST assistant/threads","GET assistant/threads","GET assistant-code","POST assistant-code"]}:wave111?{requiredRoutes:["POST boards","GET canvas","GET document-parser","POST document-parser","POST canvas/write-document","POST canvas/doc-search","POST canvas/delete","POST assistant/threads","GET assistant/threads","POST canvas/format","POST canvas/patch"]}:{})}):null;
const host=new URL(origin).host,cert=join(root,"fixture-cert.pem"),key=join(root,"fixture-key.pem");
execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN="+hostname,
  "-addext","subjectAltName=DNS:"+hostname,"-keyout",key,"-out",cert],{stdio:"ignore"});
// Trust only this fixture certificate in this process and its children.
// Never disable TLS certificate verification for Node.
setDefaultCACertificates([...getCACertificates("default"),await readFile(cert,"utf8")]);
const proxy=(req,res)=>{
  if(req.headers.host!==host){res.writeHead(421);res.end();return;}
  // Never destroy a pooled upstream socket after a normally completed
  // response: it could already be serving another asset or API request.
  const headers={...req.headers,connection:"close","x-forwarded-proto":typedAssistant?"http":"https"};
  delete headers["proxy-connection"];
  const upstream=httpRequest({hostname:"127.0.0.1",port:uiPort,path:req.url,method:req.method,headers,agent:false},r=>{
    const reply={...r.headers};
    delete reply.connection;delete reply["keep-alive"];
    res.writeHead(r.statusCode,reply);r.pipe(res);
  });
  upstream.on("error",()=>{if(!res.headersSent)res.writeHead(502);res.end();});
  res.once("close",()=>{if(!res.writableFinished)upstream.destroy();});
  req.pipe(upstream);
};
const tls=typedAssistant?createHttpServer(proxy):createHttpsServer({key:await readFile(key),cert:await readFile(cert)},proxy);
await new Promise((yes,no)=>tls.once("error",no).listen(tlsPort,"127.0.0.1",yes));
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(PATCHBOARD_|DIM0_|BETTER_AUTH_|VITE_|JAZZ_|DATABASE_URL$|APP_PORT$|PORT$|STRIPE_|APP_BASE_URL$)/.test(k)));
if(wave110||wave111||wave113||wave114||wave115||wave116||wave117){
  for(const key of Object.keys(env))if(/^(POSTGRES|PGHOST$|PGPORT$|PGDATABASE$|PGUSER$|PGPASSWORD$|QDRANT|REDIS|SASH_AI_FINANCE_PROVIDER$)/.test(key))delete env[key];
  if(wave110Audit||wave111||wave113||wave114||wave115||wave116||wave117)env.VITE_API_URL=legacyOrigin;
  if(wave111||wave113)delete env.SASH_AI_MISTRAL_OCR_KEY;
  if(wave113)for(const key of Object.keys(env))if(/DAYTONA/i.test(key))delete env[key];
}
delete env.SASH_AI_LOCAL_TAVILY_SEARCH;
delete env.SASH_AI_LOCAL_TAVILY_FETCH;
delete env.SASH_AI_LOCAL_TAVILY_PREVIEW;
delete env.SASH_AI_LOCAL_MISTRAL_OCR;
delete env.SASH_AI_LOCAL_DAYTONA_CODE;
if(wave121||wave123||wave124||wave125||wave126)for(const key of Object.keys(env))if(/DAYTONA/i.test(key))delete env[key];
if(wave115||wave120||wave121||wave123||wave124||wave125||wave126){delete env.SASH_AI_MISTRAL_OCR_KEY;for(const key of ["LINKUP_API_KEY","TAVILY_API_KEY","PERPLEXITY_API_KEY","EXA_API_KEY"])delete env[key]}
Object.assign(env,{CI:"1",PATCHBOARD_PRIVATE_ROOT:storeRoot,PATCHBOARD_PRIVATE_DEV:typedAssistant?"1":"0",PATCHBOARD_PRIVATE_ORIGIN:origin,
  PATCHBOARD_PRIVATE_PORT:String(backendPort),PATCHBOARD_OAUTH_CI_RESTART:typedAssistant?"1":"0",PATCHBOARD_QA_TYPED_RECORD:typedAssistant?"1":"0",PATCHBOARD_QA_HTTPS_TEXT_TABLE:"0",PATCHBOARD_PERSISTENT_TEXT_CATALOG:"0",PATCHBOARD_PERSISTENT_FILTERED_SHARING:"0",PATCHBOARD_PERSISTENT_MCP_TABLE_CREATE:"0",PATCHBOARD_PERSISTENT_NATIVE_ROW_EDITING:"0",PATCHBOARD_ACC051_INFLIGHT_QA:"0",
  PATCHBOARD_PRIVATE_DIM0_ONLY:"1",VITE_DIM0_JAZZ_CANVAS:"1",VITE_DIM0_QA_NATIVE_SAVED_VIEW:"0",VITE_DIM0_QA_NATIVE_CATALOG_READONLY:"0",VITE_DIM0_PERSISTENT_TEXT_CATALOG:"1",VITE_DIM0_PERSISTENT_FILTERED_SHARING:"0",VITE_DIM0_PERSISTENT_NATIVE_ROW_EDITING:rowEditing?"1":"0",...(wave80Observation||wave81Activity||wave94Activity||wave99Activity||wave100Revoke?{VITE_SASHAI_MCP_OBSERVE:"1"}:{}),...(wave81Activity||wave94Activity||wave99Activity||wave100Revoke?{VITE_SASHAI_MCP_ACTIVITY:"1",PATCHBOARD_MCP_OBSERVE:"1"}:{}),DIM0_JAZZ_PUBLIC_HOST:hostname,APP_PORT:String(uiPort),NODE_EXTRA_CA_CERTS:cert});
const jobs=[];
const persistentContexts=new Set();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function launch(command,args,cwd,extra={}){
  const child=spawn(command,args,{cwd,env:{...env,...extra},detached:true,stdio:["ignore","pipe","pipe"]});
  const denials=[];let carry="";
  child.stdout.on("data",chunk=>{
    const lines=(carry+chunk.toString()).split("\n");carry=(lines.pop()??"").slice(-4096);
    for(const line of lines){
      const prefix="PRIVATE_MCP_HTTP_DENIAL ";
      if(!line.startsWith(prefix))continue;
      try{
        const {requestId,route,method,status}=JSON.parse(line.slice(prefix.length));
        if(typeof requestId==="string"&&/^[0-9a-f-]{36}$/i.test(requestId)&&route==="/patchboard-private-mcp"&&
          ["POST","GET","DELETE","OTHER"].includes(method)&&[401,403].includes(status)){
          denials.push({requestId,route,method,status});if(denials.length>200)denials.shift();
        }
      }catch{/* never capture raw server output */}
    }
  });
  child.stderr.resume();
  const done=new Promise((yes,no)=>{child.once("error",no);child.once("exit",yes);});
  const job={child,done,denials};jobs.push(job);return job;
}
async function execute(command,args,cwd,extra={}){assert.equal(await launch(command,args,cwd,extra).done,0,"QA build/migration failed");}
async function stop(job){
  if(!job||job.child.exitCode!==null||job.child.signalCode!==null)return;
  try{process.kill(-job.child.pid,"SIGTERM");}catch{}
  await Promise.race([job.done,sleep(3000)]);
  if(job.child.exitCode===null&&job.child.signalCode===null){try{process.kill(-job.child.pid,"SIGKILL");}catch{}await job.done;}
}
async function ready(job,url){
  for(let i=0;i<160;i++){
    assert.equal(job.child.exitCode,null,"QA service exited");
    try{if((await fetch(url,{signal:AbortSignal.timeout(1000)})).ok)return;}catch{}
    await sleep(250);
  }throw Error("QA service not ready");
}
let backend,frontend,browser,backendMode="0",sharingMode="0",mcpMode="0";
const vite=join(webui,"node_modules/.bin/vite");
const options={timeout:30000};
function rawBackend(path,requestHost){
  return new Promise((yes,no)=>{
    const req=httpRequest({hostname:"127.0.0.1",port:backendPort,path,headers:{Host:requestHost}},res=>{
      res.resume();res.on("end",()=>yes({status:res.statusCode,headers:res.headers}));
    });req.on("error",no);req.setTimeout(2000,()=>req.destroy(Error("Timeout")));req.end();
  });
}
async function startBackend(enabled=backendMode,sharing=sharingMode,mcp=mcpMode){
  backendMode=enabled;sharingMode=sharing;mcpMode=mcp;
  const profile={PATCHBOARD_PRIVATE_ROOT:storeRoot,PATCHBOARD_PERSISTENT_TEXT_CATALOG:enabled,PATCHBOARD_PERSISTENT_FILTERED_SHARING:sharing,PATCHBOARD_PERSISTENT_MCP_TABLE_CREATE:mcp,PATCHBOARD_PERSISTENT_NATIVE_ROW_EDITING:rowEditing&&enabled==="1"?"1":"0"};
  backend=wave136||wave135||wave134||wave133||wave132||wave131||wave130||wave129||wave128||wave127
    ?launch(process.execPath,["--import","tsx","src/private-demo.ts"],join(patchboard,"apps/server"),profile)
    :wave126
    ?launch(process.execPath,["--import","tsx","--import","./test/helpers/wave126-multi-pdf-ocr-preload.mjs","src/private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE126_MULTI_PDF_OCR_FIXTURE:"1",SASH_AI_LOCAL_MISTRAL_OCR:"1",SASH_AI_MISTRAL_OCR_KEY:"synthetic-wave116-server"})
    :wave125||wave124
    ?launch(process.execPath,["--import","tsx","--import","./test/helpers/wave116-local-ocr-preload.mjs","src/private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE116_LOCAL_OCR_FIXTURE:"1",SASH_AI_LOCAL_MISTRAL_OCR:"1",SASH_AI_MISTRAL_OCR_KEY:"synthetic-wave116-server"})
    :wave123
    ?launch(process.execPath,["--import","tsx","--import","./test/helpers/wave123-preview-ocr-preload.mjs","src/private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE123_PREVIEW_FIXTURE:"1",DIM0_WAVE116_LOCAL_OCR_FIXTURE:"1",SASH_AI_LOCAL_MISTRAL_OCR:"1",SASH_AI_MISTRAL_OCR_KEY:"synthetic-wave116-server",SASH_AI_LOCAL_TAVILY_PREVIEW:"1",TAVILY_API_KEY:"synthetic-wave123-server"})
    :wave121
    ?launch(process.execPath,["--import","tsx","--import","./test/helpers/wave116-local-ocr-preload.mjs","test/helpers/wave121-code-private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE121_CODE_FIXTURE:"1",DIM0_WAVE116_LOCAL_OCR_FIXTURE:"1",SASH_AI_LOCAL_MISTRAL_OCR:"1",SASH_AI_MISTRAL_OCR_KEY:"synthetic-wave116-server",SASH_AI_LOCAL_DAYTONA_CODE:"1",DAYTONA_API_KEY:"synthetic-wave121-server",DAYTONA_API_URL:"https://daytona.fixture.invalid/api",DAYTONA_TARGET:"fixture"})
    :wave120
    ?launch(process.execPath,["--import","tsx","--import","./test/helpers/wave120-web-ocr-preload.mjs","src/private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE120_WEB_FIXTURE:"1",DIM0_WAVE116_LOCAL_OCR_FIXTURE:"1",SASH_AI_LOCAL_MISTRAL_OCR:"1",SASH_AI_MISTRAL_OCR_KEY:"synthetic-wave116-server",SASH_AI_LOCAL_TAVILY_SEARCH:"1",SASH_AI_LOCAL_TAVILY_FETCH:"1",TAVILY_API_KEY:"synthetic-wave120-server"})
    :wave116||wave117
    ?launch(process.execPath,["--import","tsx","--import","./test/helpers/wave116-local-ocr-preload.mjs","src/private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE116_LOCAL_OCR_FIXTURE:"1",SASH_AI_LOCAL_MISTRAL_OCR:"1",SASH_AI_MISTRAL_OCR_KEY:"synthetic-wave116-server"})
    :wave115
    ?launch(process.execPath,["--import","tsx","--import","./test/helpers/wave115-search-preload.mjs","src/private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE115_SEARCH_FIXTURE:"1",SASH_AI_LOCAL_TAVILY_SEARCH:"1",TAVILY_API_KEY:"synthetic-wave115-server"})
    :wave111
    ?launch(process.execPath,["--import","tsx","--import","./test/helpers/wave111-ocr-preload.mjs","src/private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE111_OCR_FIXTURE:"1"})
    :wave110Trading
    ?launch(process.execPath,["--import","tsx","--import","./test/helpers/wave110-finance-preload.mjs","src/private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE110_FINANCE_FIXTURE:"1",SASH_AI_FINANCE_PROVIDER:"yahoo-chart"})
    :wave101Revision
    ?launch(process.execPath,["--import","tsx","test/helpers/wave101-revision-private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE101_REVISION_FIXTURE:"1"})
    :wave99Activity||wave100Revoke
    ?launch(process.execPath,["--import","tsx","test/helpers/wave99-activity-private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE99_ACTIVITY_FIXTURE:"1"})
    :wave94Activity
    ?launch(process.execPath,["--import","tsx","test/helpers/wave94-activity-private-demo.ts"],join(patchboard,"apps/server"),{...profile,DIM0_WAVE94_ACTIVITY_FIXTURE:"1"})
    :restoreRehearsal||rowEditing||assistant||uiRegressions
    ?launch(process.execPath,["--import","tsx","src/private-demo.ts"],join(patchboard,"apps/server"),profile)
    :launch("pnpm",["--filter","@patchboard/server","exec","tsx","src/private-demo.ts"],patchboard,profile);
  for(let i=0;i<160;i++){
    assert.equal(backend.child.exitCode,null,"QA backend exited");
    try{if((await rawBackend("/health",host)).status===200)return;}catch{}
    await sleep(250);
  }throw Error("Backend readiness failed");
}
async function startFrontend(sharing=filteredSharing||presentation||restoreRehearsal||narrowChrome||passiveNote||sharedMiniAppState?"1":"0"){
  const buildDir=join(root,"native-persistent-"+sharing);
  if(captionExport||process.argv.includes("--canvas-layout-geometry")||process.argv.includes("--canvas-containment")||process.argv.includes("--canvas-caption-arrival")||process.argv.includes("--canvas-caption-edit")||sharedMiniAppState||process.argv.includes("--mini-app-lifecycle"))await execute(vite,["build","--config","vite.mini-app.config.ts"],webui);
  await execute(vite,["build","--outDir",buildDir],webui,{VITE_DIM0_PERSISTENT_FILTERED_SHARING:sharing});
  frontend=launch(vite,["preview","--outDir",buildDir,"--host","127.0.0.1","--port",String(uiPort),"--strictPort"],webui,{PATCHBOARD_PERSISTENT_TEXT_CATALOG:"1"});
  await ready(frontend,origin+"/signup");
  await ready(frontend,origin+"/patchboard-private/api/me");
  assert.deepEqual(await (await fetch(origin+"/patchboard-private/api/me")).json(),{signedIn:false});
  return buildDir;
}
const api=(page,path,data)=>page.evaluate(async({path,data})=>{
  const r=await fetch("/patchboard-private/api/"+path,{credentials:"same-origin",cache:"no-store",
    ...(data===undefined?{}:{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)})});
  return {status:r.status,body:await r.json()};
},{path,data});
const pwaEnabled=wave89Continuity||wave88Continuity||wave87Continuity||wave86Continuity||wave85Continuity||wave84Continuity||wave83Continuity||process.argv.includes("--pwa-proof")||process.argv.includes("--offline-board-reader")||process.argv.includes("--offline-image-reader")||process.argv.includes("--offline-markdown-edit")||process.argv.includes("--offline-position")||process.argv.includes("--offline-size");
const pwaLaunchArgs=()=>pwaEnabled?["--ignore-certificate-errors-spki-list="+createHash("sha256").update(execFileSync("openssl",["pkey","-pubin","-outform","DER"],{input:execFileSync("openssl",["x509","-in",cert,"-pubkey","-noout"])})).digest("base64")]:[];
const persistentBrowserOptions=()=>(wave78Restart||wave79ServiceRun||wave83Continuity||wave84Continuity||wave85Continuity||wave86Continuity||wave87Continuity||wave88Continuity||wave89Continuity)&&helium?{headless:false,executablePath:"/Applications/Helium.app/Contents/MacOS/Helium",
  args:["--no-first-run","--no-default-browser-check","--disable-background-networking",...pwaLaunchArgs()]}:{headless:true,args:pwaLaunchArgs()};
async function account(role,persistent=false){
  const userDataDir=persistent?join(root,"offline-note-browser-profile"):undefined;
  const context=userDataDir
    ? await chromium.launchPersistentContext(userDataDir,{...persistentBrowserOptions(),viewport:{width:1440,height:900},ignoreHTTPSErrors:true,serviceWorkers:pwaEnabled?"allow":"block",permissions:["clipboard-read","clipboard-write"]})
    : await browser.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true,serviceWorkers:pwaEnabled?"allow":"block",args:pwaLaunchArgs(),permissions:["clipboard-read","clipboard-write"]});
  if(userDataDir)persistentContexts.add(context);
  audit?.attach(context,role);
  await context.route("**/*",route=>{
    const u=new URL(route.request().url());
    return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(30000);
  diagnostics.watch(page,role,origin);
  page.on("pageerror",error=>console.error("LOCAL_BROWSER_ERROR",role,(process.argv.includes("--runnable-format")||sharedMiniAppState||threadRetry)?JSON.stringify(safeException(error)):""));
  page.on("response",r=>{const u=new URL(r.url());if(u.origin===origin && r.status()>=400)console.log("LOCAL_BROWSER_HTTP",r.status(),safeRequestPath(r.url()));});
  const cdp=await context.newCDPSession(page);await cdp.send("WebAuthn.enable");
  const authenticator=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
  const signup=page.getByRole("button",{name:"Create account with passkey",exact:true});
  await diagnostics.step(page,role+" signup: navigate to signup",null,()=>page.goto(origin+"/signup",{waitUntil:"load"}));
  // An unstyled page is not valid native UI evidence.
  await diagnostics.step(page,role+" signup: stylesheets ready",signup,async()=>{
    // A failed stylesheet can still have an empty CSSStyleSheet object.
    // Retry only pre-signup navigation, never an account creation or board write.
    const styled=()=>page.evaluate(()=>{
      const links=Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
      return links.some(link=>new URL(link.href).pathname.includes("/assets/index-")) &&
        links.every(link=>{try{return !!link.sheet && link.sheet.cssRules.length>0;}catch{return false;}});
    });
    for(let attempt=0;attempt<2;attempt++){
      try{await expect.poll(styled,{timeout:5000}).toBe(true);return;}
      catch(error){
        if(attempt===1)throw error;
        console.log("BROWSER_SIGNUP_STYLESHEET_RETRY",role);
        await page.reload({waitUntil:"load"});
      }
    }
  });
  await diagnostics.step(page,role+" signup: click Create account with passkey",signup,()=>signup.click({timeout:30000}));
  await diagnostics.step(page,role+" signup: wait for boards",signup,()=>expect(page).toHaveURL(origin+"/boards",options));
  const identity=await diagnostics.step(page,role+" signup: verify signed-in identity",null,async()=>{
    const result=(await api(page,"me")).body;assert.ok(result.signedIn);return result;
  });
  const credential=((threadRetry||wave108Chat||wave109Profile||wave110Trading||wave117)&&persistent||globalChat&&role==="Owner"||wave90AccountSwitch&&persistent&&role==="Owner")?(await cdp.send("WebAuthn.getCredentials",authenticator)).credentials[0]:undefined;
  return {context,page,identity,userDataDir,credential};
}
async function restartOwnerProfile(owner,offline=false,credential){
  assert.ok(typeof owner.userDataDir==="string"&&owner.userDataDir.length>0,"restartOwnerProfile requires a persistent owner profile");
  await owner.context.close();persistentContexts.delete(owner.context);
  const context=await chromium.launchPersistentContext(owner.userDataDir,{...persistentBrowserOptions(),viewport:{width:1440,height:900},ignoreHTTPSErrors:true,serviceWorkers:pwaEnabled?"allow":"block",permissions:["clipboard-read","clipboard-write"]});
  persistentContexts.add(context);
  audit?.attach(context,"Owner restarted");
  if(offline)await context.setOffline(true);
  await context.route("**/*",route=>{
    const u=new URL(route.request().url());
    return u.origin===origin||["data:","blob:"].includes(u.protocol)?route.continue():route.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(30000);
  diagnostics.watch(page,"Owner restarted",origin);
  page.on("pageerror",()=>console.error("LOCAL_BROWSER_ERROR","Owner restarted"));
  page.on("response",response=>{const u=new URL(response.url());if(u.origin===origin&&response.status()>=400)console.log("LOCAL_BROWSER_HTTP",response.status(),safeRequestPath(response.url()));});
  const cdp=await context.newCDPSession(page);await cdp.send("WebAuthn.enable");
  const authenticator=await cdp.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
  if(credential)await cdp.send("WebAuthn.addCredential",{...authenticator,credential});
  if(offline){
    await context.setOffline(true);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions",{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    owner.offlineCdp=cdp;
  }
  owner.context=context;owner.page=page;
  return page;
}
async function stopClosedStore(){
  assert.equal(backend.child.exitCode,null);
  assert.equal(backend.child.kill("SIGTERM"),true);
  const result=await Promise.race([backend.done,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error("Graceful stop timed out; do not copy")),20000);timer.unref();backend.done.finally(()=>clearTimeout(timer));})]);
  assert.equal(result,0,"Backend did not close cleanly; do not copy");
}
async function offline(action){
  const phase=stage;
  const mark=substep=>{if(uiRegressions){stage=phase+": "+substep;console.log("OFFLINE_STEP",stage);}};
  mark("stop backend and wait for Jazz close");
  if(restoreRehearsal||rowEditing||uiRegressions)await stopClosedStore();else await stop(backend);
  process.env.JAZZ_APP_DIR=join(patchboard,"packages/jazz-schema");
  mark("open offline Jazz store");
  const jazz=await createJazz({app,permissions,store:sqlite({path:join(storeRoot,"jazz")}),authenticate:()=>null}).ready();
  try{mark("read or seed fixture");await action(jazz.db);}
  finally{await jazz.close();}
  mark("restart backend");
  await startBackend();
  stage=phase;
}
const save=(name,data)=>writeFile(join(evidence,name+".json"),JSON.stringify(data,null,2),{mode:0o600});
const grid=page=>page.getByRole("table",{name:"Saved view records"});
const names=["typedDatasets","typedFields","typedViews","typedRecords","typedCatalogReceipts","typedCatalogEvents","typedPatchReceipts","typedPatchEvents"];
const zero=Object.fromEntries(names.map(n=>[n,0]));
const one={...zero,typedDatasets:1,typedFields:1,typedViews:1,typedRecords:1,typedCatalogReceipts:1,typedCatalogEvents:1,typedPatchReceipts:1,typedPatchEvents:1};
const counts=s=>Object.fromEntries(names.map(n=>[n,s[n].length]));
async function snapshot(board,page){
  if(page)await page.goto("about:blank");
  let rows;
  await offline(async db=>{rows=Object.fromEntries(await Promise.all(names.map(async n=>[n,(await db.all(app[n].where({boardId:board}))).sort((a,b)=>a.id.localeCompare(b.id))])));});
  return rows;
}


async function runFilteredSharing(board,owner,recipient){
  const op=owner.page,rp=recipient.page,boardUrl=origin+"/boards/"+board;
  const openData=async()=>{
    await op.getByRole("button",{name:"Open board Data"}).click();
    const data=op.getByRole("region",{name:"Board Data"});
    await expect(data).toBeVisible(options);
    return data;
  };
  const see=async(page,text,total)=>{
    await expect(grid(page).getByRole("cell",{name:text,exact:true})).toBeVisible(options);
    await expect(page.getByText(total+" matching records",{exact:true})).toBeVisible(options);
    await expect(grid(page).getByRole("columnheader")).toHaveCount(1);
    await expect(grid(page).getByRole("columnheader",{name:"Title",exact:true})).toBeVisible();
  };
  const cleared=async()=>{
    await expect(rp.getByRole("alert")).toContainText("revoked or is unavailable",options);
    await expect(grid(rp)).toHaveCount(0);
    await expect(rp.getByText(/matching records/)).toHaveCount(0);
    await expect(rp.getByRole("button",{name:"First page"})).toBeDisabled();
    await expect(rp.getByRole("button",{name:"Next page"})).toBeDisabled();
  };
  stage="catalog-only profile does not expose sharing routes";
  await stop(backend);await startBackend("1","0");
  await op.goto(boardUrl);
  assert.equal((await api(op,"records/views?board_id="+board)).status,200);
  for(const action of ["create","share","revoke","query","revise"])
    assert.equal((await api(op,"records/views/"+action,{})).status,404);
  assert.equal((await api(op,"records/views/shares?board_id="+board)).status,404);
  stage="native table, rows and filtered view";
  await stop(backend);await startBackend("1","1");
  await op.goto(boardUrl);
  let data=await openData();
  await expect(data.getByText("No saved views on this board.",{exact:true})).toBeVisible(options);
  const tableResponse=op.waitForResponse(r=>r.url().endsWith("/records/tables/create")&&r.request().method()==="POST");
  await data.getByLabel("Table name",{exact:true}).fill("Persistent sharing");
  await data.getByRole("button",{name:"Create table",exact:true}).click();
  const table=await tableResponse;assert.equal(table.status(),201);
  const created=await table.json(),tableInput=table.request().postDataJSON();
  const {datasetId:dataset,fieldId:title,defaultViewId:allRows}=created;
  await expect(grid(op)).toHaveAttribute("data-view-id",allRows,options);
  const added=[],inputs=[];
  for(const value of ["Demo alpha","Internal planning","Demo beta"]){
    const response=op.waitForResponse(r=>r.url().endsWith("/records/rows/create")&&r.request().method()==="POST");
    await data.getByLabel("New row Title",{exact:true}).fill(value);
    await data.getByRole("button",{name:"Add row",exact:true}).click();
    const reply=await response;assert.equal(reply.status(),201);
    const row=await reply.json();
    assert.equal(row.updatedBy,owner.identity.accountId);
    added.push(row);inputs.push(reply.request().postDataJSON());
    await expect(op.getByText(added.length+" matching records",{exact:true})).toBeVisible(options);
    await expect(data.getByLabel("New row Title",{exact:true})).toHaveValue("");
  }
  await see(op,"Demo alpha",3);
  await data.getByRole("button",{name:"Next page"}).click();await see(op,"Demo beta",3);
  await data.getByRole("button",{name:"Next page"}).click();await see(op,"Internal planning",3);
  await data.getByLabel("Saved view name",{exact:true}).fill("Demo items");
  await data.getByLabel("Title starts with",{exact:true}).fill("Demo");
  const saveResponse=op.waitForResponse(r=>r.url().endsWith("/records/views/create")&&r.request().method()==="POST");
  await data.getByRole("button",{name:"Save view",exact:true}).click();
  const saved=await saveResponse;assert.equal(saved.status(),201);
  const view=(await saved.json()).viewId,definition=saved.request().postDataJSON();
  const ref={board_id:board,dataset_id:dataset,view_id:view};
  await see(op,"Demo alpha",2);
  await expect(grid(op)).toHaveAttribute("data-view-id",view);
  await op.screenshot({animations:"disabled",path:join(evidence,"owner-filtered.png")});
  await op.keyboard.press("Escape");
  stage="native copied link and independent recipient";
  await rp.getByRole("button",{name:"Sign out",exact:true}).click();
  await expect(rp).toHaveURL(origin+"/signin",options);
  await op.getByRole("button",{name:"Share this board"}).click();
  const group=op.getByRole("group",{name:"Share saved view Demo items",exact:true});
  const issueResponse=op.waitForResponse(r=>r.url().endsWith("/records/views/share")&&r.request().method()==="POST");
  await group.getByRole("button",{name:"Create view link",exact:true}).click();
  const issue=await issueResponse;assert.equal(issue.status(),201);
  const issued=await issue.json();
  await group.getByRole("button",{name:"Copy view link",exact:true}).click();
  await expect(group.getByText("View link copied.",{exact:true})).toBeVisible(options);
  const copied=await op.evaluate(()=>navigator.clipboard.readText());
  const u=new URL(copied);
  assert.equal(u.origin,origin);assert.equal(u.pathname,"/shared-view/"+board+"/"+dataset+"/"+view);
  assert.equal(u.search,"");assert.match(u.hash,/^#share=[A-Za-z0-9_-]{43}$/);
  assert.equal(new URLSearchParams(u.hash.slice(1)).get("share"),issued.shareToken);
  const query={...ref,share_token:issued.shareToken,page_size:1};
  const metadataPath="records/views/shares?"+new URLSearchParams(ref);
  const active={shareId:issued.shareId,shareVersion:1,revoked:false};
  assert.deepEqual((await api(op,metadataPath)).body.shares,[active]);
  await op.keyboard.press("Escape");
  const boardFetches=[];
  const observeLanding=r=>{
    if(["/patchboard-private/api/board","/patchboard-private/api/canvas","/patchboard-private/api/join"].includes(new URL(r.url()).pathname))boardFetches.push(true);
  };
  rp.on("request",observeLanding);
  await rp.goto(copied,{waitUntil:"domcontentloaded"});
  await rp.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
  await see(rp,"Demo alpha",2);
  assert.equal((await api(rp,"me")).body.id,recipient.identity.id);
  assert.deepEqual(boardFetches,[]);rp.off("request",observeLanding);
  assert.equal((await api(rp,"records/views/query",{...query,record_id:added[1].recordId})).status,404);
  assert.equal((await api(rp,"records/views/query",{...query,requested_field_ids:[randomUUID()]})).status,400);
  const first=await api(rp,"records/views/query",query);
  assert.equal(first.status,200);assert.deepEqual(first.body.fields,[title]);
  assert.deepEqual(first.body.columns,[{id:title,name:"Title"}]);
  assert.deepEqual(first.body.rows.map(r=>r.cells),[{[title]:"Demo alpha"}]);
  await rp.getByRole("button",{name:"Next page"}).click();await see(rp,"Demo beta",2);
  await expect(rp.getByText("Internal planning",{exact:true})).toHaveCount(0);
  await rp.screenshot({animations:"disabled",path:join(evidence,"recipient-page-two.png")});
  const denied={
    canvas:(await api(rp,"canvas?board_id="+board)).status,
    table:(await api(rp,"records/tables/create",{...tableInput,request_id:randomUUID()})).status,
    row:(await api(rp,"records/rows/create",{...inputs[0],request_id:randomUUID()})).status,
    view:(await api(rp,"records/views/create",definition)).status,
    list:(await api(rp,"records/views?board_id="+board)).status,
    ownerQuery:(await api(rp,"records/views/owner-query",{...ref,page_size:1})).status,
    shares:(await api(rp,metadataPath)).status,
    issue:(await api(rp,"records/views/share",ref)).status,
    revoke:(await api(rp,"records/views/revoke",{...ref,share_id:issued.shareId,expected_version:1})).status,
    otherView:(await api(rp,"records/views/query",{...query,view_id:allRows})).status,
  };
  assert.ok(Object.values(denied).every(status=>status===403),JSON.stringify(denied));
  assert.deepEqual((await api(rp,"boards")).body.boards,[]);
  assert.deepEqual((await api(rp,"account/connected-apps")).body.grants,[]);
  const unsupported={
    dataset:(await api(rp,"records/dataset?"+new URLSearchParams({board_id:board,dataset_id:dataset}))).status,
    patch:(await api(op,"records/patch",{})).status,
    revise:(await api(op,"records/views/revise",{})).status,
  };
  assert.deepEqual(unsupported,{dataset:404,patch:404,revise:404});
  const meta=await (await fetch(origin+"/.well-known/oauth-authorization-server/patchboard-auth")).json();
  assert.ok(Array.isArray(meta.scopes_supported)&&!meta.scopes_supported.includes("table:create"));

  stage="active share survives restart of both durable stores";
  const before=await snapshot(board,op);
  const expected={...one,typedViews:2,typedRecords:3,typedPatchReceipts:3,typedPatchEvents:3};
  assert.deepEqual(counts(before),expected);
  assert.deepEqual(before.typedRecords.map(r=>r.cells[title]).sort(),["Demo alpha","Demo beta","Internal planning"]);
  assert.deepEqual(before.typedRecords.map(r=>r.updatedBy),Array(3).fill(owner.identity.accountId));
  assert.deepEqual(before.typedViews.find(v=>v.id===view).allowedFieldIds,[title]);
  await op.goto(boardUrl);
  assert.deepEqual((await api(op,metadataPath)).body.shares,[active]);
  const next=await api(rp,"records/views/query",{...query,cursor:first.body.nextCursor});
  assert.equal(next.status,200);assert.deepEqual(next.body.rows.map(r=>r.cells),[{[title]:"Demo beta"}]);
  await rp.reload();await see(rp,"Demo alpha",2);
  await rp.getByRole("button",{name:"Next page"}).click();await see(rp,"Demo beta",2);
  await rp.screenshot({animations:"disabled",path:join(evidence,"recipient-after-restart.png")});

  stage="native revoke and next fetch clears recipient";
  await op.getByRole("button",{name:"Share this board"}).click();
  const revokeResponse=op.waitForResponse(r=>r.url().endsWith("/records/views/revoke")&&r.request().method()==="POST");
  await group.getByRole("button",{name:"Revoke view link",exact:true}).click();
  const revoked=await revokeResponse;assert.equal(revoked.status(),200);
  const revokedMetadata={shareId:issued.shareId,shareVersion:2,revoked:true};
  assert.deepEqual(await revoked.json(),revokedMetadata);
  await expect(group.getByText("View link revoked.",{exact:true})).toBeVisible(options);
  const denial=rp.waitForResponse(r=>r.url().endsWith("/records/views/query")&&r.status()===403);
  await rp.getByRole("button",{name:"Refresh view"}).click();await denial;await cleared();
  await rp.screenshot({animations:"disabled",path:join(evidence,"recipient-revoked.png")});
  await rp.reload();await cleared();
  const after=await snapshot(board,op);assert.deepEqual(after,before);
  await rp.reload();await cleared();
  await op.goto(boardUrl);assert.deepEqual((await api(op,metadataPath)).body.shares,[revokedMetadata]);
  data=await openData();
  await data.getByRole("button",{name:"Open saved view All rows",exact:true}).click();
  await see(op,"Demo alpha",3);
  await data.getByRole("button",{name:"Next page"}).click();await see(op,"Demo beta",3);
  await data.getByRole("button",{name:"Next page"}).click();await see(op,"Internal planning",3);
  await op.keyboard.press("Escape");

  console.log("PERSISTENT_FILTERED_SHARING_RESTART_REVOKE_PASS",JSON.stringify({viewId:view,shareId:issued.shareId,activeAfterRestart:true,revokedNextFetch:403,ownerRetained:3,counts:counts(after)}));
  stage="quiesce browser pages before switching sharing off";
  // Stop periodic canvas traffic before intentionally taking its services down.
  // This is a profile/build switch, not the live revocation/restart test above.
  await op.goto("about:blank");await rp.goto("about:blank");
  await stop(frontend);await stop(backend);
  stage="start catalog-only backend and build";
  await startBackend("1","0");await startFrontend("0");
  stage="catalog-only Owner readback";
  await op.goto(boardUrl);
  await rp.goto(origin+"/boards");
  assert.equal((await api(op,"me")).body.id,owner.identity.id);
  assert.equal((await api(rp,"me")).body.id,recipient.identity.id);
  data=await openData();await data.getByRole("button",{name:"Open saved view All rows",exact:true}).click();
  await see(op,"Demo alpha",3);
  await expect(data.getByRole("button",{name:"Save view",exact:true})).toHaveCount(0);
  await expect(data.getByRole("button",{name:"Add row",exact:true})).toBeVisible();
  await op.keyboard.press("Escape");
  await op.getByRole("button",{name:"Share this board"}).click();
  await expect(op.getByRole("region",{name:"Saved view links"})).toHaveCount(0);
  stage="catalog-only ordinary invitation";
  const ordinary=op.waitForResponse(r=>r.url().endsWith("/api/invite")&&r.request().method()==="POST");
  await op.getByRole("dialog").getByRole("button",{name:"Create link",exact:true}).click();
  assert.equal((await ordinary).status(),201);
  stage="catalog-only direct route denials";
  const off={
    create:(await api(op,"records/views/create",definition)).status,
    share:(await api(op,"records/views/share",ref)).status,
    revoke:(await api(op,"records/views/revoke",{...ref,share_id:issued.shareId,expected_version:2})).status,
    shares:(await api(op,metadataPath)).status,
    query:(await api(rp,"records/views/query",query)).status
  };
  assert.ok(Object.values(off).every(status=>status===404),JSON.stringify(off));
  stage="catalog-only landing and durable audit";
  const offPage=await recipient.context.newPage();await offPage.goto(copied,{waitUntil:"domcontentloaded"});
  await expect(offPage.getByRole("heading",{name:"Saved view unavailable",exact:true})).toBeVisible(options);
  assert.deepEqual(await snapshot(board,op),before);
  assert.deepEqual(boardFetches,[]);
  await save("persistent-filtered-sharing-trace",{
    profile:"persistent HTTPS local fixture",qaFlags:false,created,viewId:view,shareId:issued.shareId,
    rows:added.map(r=>r.recordId),allowedField:title,canonicalTitles:["Demo alpha","Demo beta","Internal planning"],
    filteredTitles:["Demo alpha","Demo beta"],actualClipboard:true,recipientMemberships:0,oauthGrants:0,
    activeMetadata:active,activeAfterRestart:true,oldCursorAfterRestart:true,revokedMetadata,
    revokedNextFetch:403,clearedGridAndCount:true,disabledPagination:true,reloadAndRestartDenied:true,
    denied,unsupported,off,ordinaryInviteStatus:201,counts:counts(before),ownerRetained:3,unchanged:true
  });
  console.log("PERSISTENT_FILTERED_SHARING_PASS",JSON.stringify({datasetId:dataset,fieldId:title,viewId:view,shareId:issued.shareId,counts:counts(before),activeAfterRestart:true,revokedNextFetch:403,ownerRetained:3,off}));
}

const mcpURL=origin+"/patchboard-private-mcp",callback="http://127.0.0.1:7432/callback";
const args=(board,requestId=randomUUID(),name="Persistent MCP rehearsal")=>({operation:"dataset.create.v1",input:{
  board_id:board,request_id:requestId,name,primary_field_name:"Title",default_view_name:"All rows"}});
const clientList=[];
async function authorize(account,board,scope,label,language="en"){
  const meta=await fetch(origin+"/.well-known/oauth-authorization-server/patchboard-auth");
  assert.equal(meta.status,200);const metadata=await meta.json();
  for(const key of ["registration_endpoint","authorization_endpoint","token_endpoint"])assert.equal(new URL(metadata[key]).origin,origin);
  const reg=await fetch(metadata.registration_endpoint,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
    client_name:label,application_type:"native",redirect_uris:[callback],token_endpoint_auth_method:"none",
    grant_types:["authorization_code"],response_types:["code"],scope
  })});
  assert.equal(reg.status,201);const {client_id}=await reg.json();
  const verifier=randomBytes(32).toString("base64url"),state=randomUUID();
  const auth=new URL(metadata.authorization_endpoint);
  for(const [k,v] of Object.entries({client_id,response_type:"code",redirect_uri:callback,code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256",state,scope,resource:mcpURL}))auth.searchParams.set(k,v);
  const page=account.page;
  await page.route(callback+"**",route=>route.fulfill({status:200,body:"Local callback"}));
  await page.goto(auth.href,{waitUntil:"domcontentloaded"});
  await expect(page).toHaveURL(url=>url.origin===origin&&url.searchParams.get("client_id")===client_id&&["/signin","/patchboard-private/oauth-consent"].includes(url.pathname));
  if(new URL(page.url()).pathname==="/signin")await page.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
  const russian=language==="ru";
  await expect(page.getByRole("heading",{name:russian?"Разрешить подключение к SashAI":"Authorize a SashAI connection",exact:true})).toBeVisible(options);
  await expect(page.locator("html")).toHaveAttribute("lang",language);
  if(presentation){
    assert.ok((await page.title()).startsWith("SashAI"));
    assert.equal(await page.locator("#board option").count(),2);
    assert.equal(await page.locator("#board option").nth(1).getAttribute("value"),board);
    await expect(page.locator("#board option").nth(1)).toHaveText("Persistent catalog rehearsal ("+(russian?"Владелец":"owner")+")");
    for(const permission of scope.split(" "))await expect(page.getByText(permission,{exact:true})).toBeVisible();
  }
  if(scope.includes("table:create"))await expect(page.getByText("table:create",{exact:true})).toBeVisible(options);
  await page.getByLabel(russian?"Доска для подключения":"Approved board").selectOption(board);
  if(presentation)await page.screenshot({path:join(evidence,"consent-"+language+".png")});
  if(label==="Persistent scoped MCP")await page.screenshot({path:join(evidence,"sdk-consent.png")});
  await page.getByRole("button",{name:russian?"Разрешить доступ":"Authorize selected board"}).click();
  await page.waitForURL(url=>url.origin==="http://127.0.0.1:7432"&&url.searchParams.get("state")===state,{timeout:15000});
  const code=new URL(page.url()).searchParams.get("code");assert.ok(code);
  const token=await fetch(metadata.token_endpoint,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"authorization_code",code,client_id,redirect_uri:callback,code_verifier:verifier,resource:mcpURL})});
  assert.equal(token.status,200);const {access_token}=await token.json();assert.ok(access_token);
  await page.goto(origin+"/settings");
  const grant=(await api(page,"account/connected-apps")).body.grants.find(g=>g.clientId===client_id&&g.boardId===board);
  assert.ok(grant);assert.equal(grant.grantVersion,1);
  const sql=new DatabaseSync(join(root,"auth","better-auth.sqlite"),{readOnly:true});
  try{
    const rows=sql.prepare("SELECT scopes FROM oauthConsent WHERE userId=? AND clientId=? AND referenceId=?").all(account.identity.id,client_id,grant.id);
    assert.equal(rows.length,1);
    assert.deepEqual(JSON.parse(rows[0].scopes).sort(),scope.split(" ").sort());
  }finally{sql.close();}
  return {token:access_token,board,clientId:client_id,grant};
}
async function connect(g){
  const c=new Client({name:"native-mcp-catalog-proof",version:"1"});
  clientList.push(c);
  await c.connect(new StreamableHTTPClientTransport(new URL(mcpURL),{requestInit:{headers:{Authorization:"Bearer "+g.token}}}));
  return c;
}
const listed=async c=>(await c.listTools()).tools.some(t=>t.name==="call-api-write");
const invoke=(c,input)=>c.callTool({name:"call-api-write",arguments:input});
function success(reply){assert.equal(reply.rejected,undefined);assert.equal(reply.isError,undefined);return JSON.parse(reply.content[0].text);}
function denied(reply,code){assert.equal(reply.isError,true);if(code)assert.equal(reply.content[0].text,code);}
const views=async(page,board)=>(await api(page,"records/views?board_id="+board));
async function nativeRead(page,board,created){
  await page.goto(origin+"/boards/"+board);
  await page.getByRole("button",{name:"Open board Data"}).click();
  const data=page.getByRole("region",{name:"Board Data"});
  await expect(data.getByRole("heading",{name:"Persistent MCP rehearsal",exact:true})).toBeVisible(options);
  await data.getByRole("button",{name:"Open saved view All rows",exact:true}).click();
  const t=grid(page);await expect(t).toBeVisible(options);
  await expect(t).toHaveAttribute("data-dataset-id",created.datasetId);
  await expect(t).toHaveAttribute("data-view-id",created.defaultViewId);
  await expect(t.getByRole("columnheader",{name:"Title",exact:true})).toHaveAttribute("data-field-id",created.fieldId);
  await expect(data.getByText("0 matching records",{exact:true})).toBeVisible(options);
  const v=await views(page,board);assert.equal(v.status,200);assert.equal(v.body.views.length,1);
  assert.deepEqual({datasetId:v.body.views[0].datasetId,fieldId:v.body.views[0].fields[0].id,defaultViewId:v.body.views[0].viewId},
    {datasetId:created.datasetId,fieldId:created.fieldId,defaultViewId:created.defaultViewId});
  return {datasetId:await t.getAttribute("data-dataset-id"),defaultViewId:await t.getAttribute("data-view-id"),fieldId:await t.getByRole("columnheader").getAttribute("data-field-id")};
}


async function runPersistentMcp(board,owner,other){
  const op=owner.page,np=other.page;
  const metadata=async()=>(await (await fetch(origin+"/.well-known/oauth-authorization-server/patchboard-auth")).json());
  const checkScopes=async enabled=>assert.equal((await metadata()).scopes_supported.includes("table:create"),enabled);
  const expected={...zero,typedDatasets:1,typedFields:1,typedViews:1,typedCatalogReceipts:1,typedCatalogEvents:1};
  const switchProfile=async mcp=>{
    await op.goto("about:blank");await np.goto("about:blank");
    await stop(backend);await startBackend("1","0",mcp);
    await op.goto(origin+"/boards");await np.goto(origin+"/boards");
  };
  const grantState=id=>{
    const sql=new DatabaseSync(join(root,"auth","better-auth.sqlite"),{readOnly:true});
    try{
      const g=sql.prepare("SELECT grant_version,revoked_at_ms FROM patchboard_oauth_grant WHERE id=?").get(id);
      return {version:g.grant_version,revoked:g.revoked_at_ms!==null,
        leases:sql.prepare("SELECT count(*) n FROM patchboard_mcp_write_lease WHERE grant_id=?").get(id).n,
        pending:!!sql.prepare("SELECT 1 FROM patchboard_grant_disconnect_pending WHERE grant_id=?").get(id)};
    }finally{sql.close();}
  };
  stage="catalog-only profile and old grant";
  await switchProfile("0");await checkScopes(false);
  const old=await authorize(owner,board,"board:read board:write","Persistent old scope");
  const oldClient=await connect(old);assert.equal(await listed(oldClient),false);
  denied(await invoke(oldClient,args(board)));
  assert.deepEqual(counts(await snapshot(board,op)),zero);
  stage="persistent MCP opt-in; old grant still lacks scope";
  await switchProfile("1");await checkScopes(true);
  const unauth=await fetch(mcpURL,{method:"POST",headers:{"content-type":"application/json",Accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list"})});
  assert.equal(unauth.status,401);
  assert.match(unauth.headers.get("www-authenticate")??"",/table:create/);
  await unauth.body?.cancel();
  assert.equal(await listed(oldClient),false);
  denied(await invoke(oldClient,args(board)));
  const missing=await authorize(owner,board,"board:read table:create","Persistent missing write");
  const missingClient=await connect(missing);assert.equal(await listed(missingClient),false);
  denied(await invoke(missingClient,args(board)));
  assert.deepEqual(counts(await snapshot(board,op)),zero);
  stage="current Viewer denied on same board";
  const scope="board:read board:write table:create";
  await op.goto(origin+"/boards");await np.goto(origin+"/boards");
  const invite=await api(op,"invite",{board_id:board,role:"viewer"});assert.equal(invite.status,201);
  const joined=await api(np,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")});assert.equal(joined.status,200);
  const viewer=await authorize(other,board,scope,"Persistent Viewer");
  const viewerClient=await connect(viewer);assert.equal(await listed(viewerClient),false);
  denied(await invoke(viewerClient,args(board)));
  assert.deepEqual(counts(await snapshot(board,op)),zero);
  stage="native Owner explicit consent and scoped SDK create";
  const consent=await authorize(owner,board,scope,"Persistent scoped MCP");
  const client=await connect(consent);
  const tools=(await client.listTools()).tools.map(t=>t.name);
  assert.ok(tools.includes("call-api-write"));
  assert.ok(!tools.includes("patch_typed_record")&&!tools.includes("read_typed_view"));
  denied(await invoke(client,args(randomUUID())),"BOARD_ACCESS_DENIED");
  const command=args(board);
  denied(await invoke(client,{...command,operation:"dataset.delete.v1"}));
  denied(await invoke(client,{...command,input:{...command.input,actor_id:owner.identity.accountId}}));
  assert.deepEqual(counts(await snapshot(board,op)),zero);
  const created=success(await invoke(client,command));assert.equal(created.replayed,false);
  const replay=success(await invoke(client,command));assert.deepEqual(replay,{...created,replayed:true});
  denied(await invoke(client,{...command,input:{...command.input,name:"Conflicting name"}}),"CATALOG_REQUEST_ID_CONFLICT");
  assert.deepEqual(grantState(consent.grant.id),{version:1,revoked:false,leases:0,pending:false});
  const native=await nativeRead(op,board,created);
  await op.screenshot({path:join(evidence,"native-grid.png")});
  const stored=await snapshot(board,op);
  assert.deepEqual(counts(stored),expected);
  const receipt=stored.typedCatalogReceipts[0],event=stored.typedCatalogEvents[0];
  assert.equal(receipt.actorId,owner.identity.accountId);assert.equal(receipt.requestId,command.input.request_id);
  assert.equal(receipt.id,created.receiptId);assert.equal(event.id,created.eventId);assert.equal(event.receiptId,receipt.id);
  assert.equal(stored.typedDatasets[0].id,created.datasetId);assert.equal(stored.typedFields[0].id,created.fieldId);assert.equal(stored.typedViews[0].id,created.defaultViewId);
  stage="restart readback and original SDK replay";
  const again=success(await invoke(client,command));assert.deepEqual(again,replay);
  const afterRestart=await nativeRead(op,board,created);assert.deepEqual(afterRestart,native);
  await op.screenshot({path:join(evidence,"native-grid-after-restart.png")});
  stage="disable MCP alone with original grant still live";
  await switchProfile("0");await checkScopes(false);
  assert.equal(await listed(client),false);denied(await invoke(client,args(board)));
  assert.deepEqual(await nativeRead(op,board,created),native);
  assert.deepEqual(await snapshot(board,op),stored);
  stage="re-enable and disconnect exact native Settings grant";
  await switchProfile("1");await checkScopes(true);
  assert.equal(await listed(client),true);
  await op.goto(origin+"/settings");
  const settings=op.getByRole("listitem").filter({hasText:"Client "+consent.clientId});
  await expect(settings.getByRole("button",{name:"Disconnect",exact:true})).toBeEnabled(options);
  op.once("dialog",dialog=>dialog.accept());
  const disconnectResponse=op.waitForResponse(r=>r.url().endsWith("/account/connected-apps/revoke")&&r.request().method()==="POST");
  await settings.getByRole("button",{name:"Disconnect",exact:true}).click();
  await expect(settings.getByRole("button",{name:"Disconnected",exact:true})).toBeDisabled(options);
  const disconnected=await disconnectResponse;assert.equal(disconnected.status(),200);
  assert.deepEqual(grantState(consent.grant.id),{version:2,revoked:true,leases:0,pending:false});
  const fresh=args(board,randomUUID(),"Must not create after disconnect");
  await assert.rejects(()=>invoke(client,fresh),error=>error instanceof StreamableHTTPError&&error.code===401);
  const independent=success(await oldClient.callTool({name:"read_board",arguments:{board_id:board}}));assert.equal(independent.board_id,board);
  assert.deepEqual(await snapshot(board,op),stored);
  assert.deepEqual(await nativeRead(op,board,created),native);
  assert.equal((await api(op,"me")).body.accountId,owner.identity.accountId);
  // Same revoked grant after another restart: still a real HTTP 401.
  await assert.rejects(()=>invoke(client,args(board)),error=>error instanceof StreamableHTTPError&&error.code===401);
  await save("persistent-mcp-table-create-trace",{profile:"persistent HTTPS local fixture",qaFlags:false,sharing:false,
    initial:zero,oldGrantDenied:true,missingWriteDenied:true,viewerDenied:true,wrongBoardDenied:true,unsupportedOperationDenied:true,
    consentedScopes:scope.split(" "),discovery:tools,created,replay,native,afterRestart,identicalRetry:true,writerPreserved:true,
    offDiscoveryAbsent:true,offCachedDenied:true,disconnectStatus:200,postDisconnectHttp:401,postRestartDisconnectHttp:401,
    grant:grantState(consent.grant.id),independentClientUsable:true,postDisconnectCounts:counts(stored),unchanged:true,installedClientTested:false});
  console.log("PERSISTENT_MCP_TABLE_CREATE_PASS",JSON.stringify({created,replay,native,afterRestart,disconnectStatus:200,postDisconnectHttp:401,counts:counts(stored)}));
}


/** Three passkey sessions; exercise the real native editor and the same authority. */
async function runNativeRowEditing(board,owner,editor,viewer){
  const op=owner.page,ep=editor.page,vp=viewer.page,url=origin+"/boards/"+board;
  const opened=async page=>{await page.bringToFront();await navigateStyled(page,url);await page.getByRole("button",{name:"Open board Data"}).click();};
  const allRows=page=>page.getByRole("button",{name:"Open saved view All rows",exact:true});
  const edit=page=>grid(page).getByRole("button",{name:"Edit row",exact:true});
  const draft=page=>page.getByRole("textbox",{name:"Edit row Title",exact:true});
  const submit=page=>page.getByRole("button",{name:"Save row",exact:true});
  const patchResponse=page=>page.waitForResponse(r=>r.url().endsWith("/records/rows/patch")&&r.request().method()==="POST");
  const people=[owner,editor,viewer];
  assert.equal(new Set(people.map(p=>p.identity.accountId)).size,3);
  stage="row editing owner creates primary text table and row";
  await opened(op);
  stage="row editing fill table name";
  await op.getByLabel("Table name",{exact:true}).fill("Native row edit proof");
  const create=op.waitForResponse(r=>r.url().endsWith("/records/tables/create")&&r.request().method()==="POST");
  stage="row editing click create table";
  await op.getByRole("button",{name:"Create table",exact:true}).click();
  const createdResponse=await create;assert.equal(createdResponse.status(),201);
  const created=await createdResponse.json();
  stage="row editing fill initial row";
  await op.getByLabel("New row Title",{exact:true}).fill("Original row");
  const add=op.waitForResponse(r=>r.url().endsWith("/records/rows/create")&&r.request().method()==="POST");
  stage="row editing click add row";
  await op.getByRole("button",{name:"Add row",exact:true}).click();
  const added=await add;assert.equal(added.status(),201);
  const row=await added.json();
  await expect(grid(op).getByRole("cell",{name:"Original row",exact:true})).toBeVisible(options);
  const ref={board_id:board,dataset_id:created.datasetId,view_id:created.defaultViewId};
  const payload={board_id:board,dataset_id:created.datasetId,record_id:row.recordId,
    field_id:created.fieldId,schema_version:created.schemaVersion,expected_version:1,value:"Unauthorized",request_id:randomUUID()};
  const canonical=async()=>{
    const response=await api(op,"records/views/owner-query",{...ref,page_size:1});
    assert.equal(response.status,200);assert.equal(response.body.rows.length,1);return response.body.rows[0];
  };
  await op.keyboard.press("Escape");
  async function invite(person,role){
    await op.bringToFront();await op.goto(url);await op.getByRole("button",{name:"Share this board"}).click();
    const dialog=op.getByRole("dialog");
    await dialog.getByRole("radio",{name:role==="editor"?"Edit":"View",exact:true}).click();
    await dialog.getByRole("button",{name:"Create link",exact:true}).click();
    const link=await dialog.getByLabel("Invitation link").inputValue();
    assert.equal(new URL(link).origin,origin);
    await dialog.getByRole("button",{name:"Close",exact:true}).click();
    assert.equal((await api(person.page,"records/editable-views?board_id="+board)).status,403);
    await person.page.bringToFront();await person.page.goto(link);
    const review=person.page.getByRole("button",{name:"Review invitation",exact:true});
    if(await review.isVisible())await review.click();
    await person.page.getByRole("button",{name:"Accept invitation",exact:true}).click();
    await expect(person.page).toHaveURL(url,options);
    const identity=await api(person.page,"canvas?board_id="+board);
    assert.equal(identity.body.role,role==="editor"?"member":"viewer");
  }
  stage="row editing direct board membership";
  await invite(editor,"editor");await invite(viewer,"viewer");
  await expect(vp.getByRole("button",{name:"Open board Data"})).toHaveCount(0,options);
  assert.equal((await api(vp,"records/editable-views?board_id="+board)).status,403);
  assert.equal((await api(vp,"records/editable-view-query",{...ref,page_size:1})).status,403);
  assert.equal((await api(vp,"records/rows/patch",payload)).status,403);
  assert.equal((await api(ep,"records/views?board_id="+board)).status,403);
  assert.equal((await api(ep,"records/views/owner-query",{...ref,page_size:1})).status,403);
  assert.equal((await api(op,"records/patch",{})).status,404);
  assert.equal((await canonical()).version,1);

  stage="Editor saves a valid native row change";
  await opened(ep);await allRows(ep).click();
  await expect(ep.getByRole("button",{name:"Create table",exact:true})).toHaveCount(0);
  await expect(ep.getByRole("button",{name:"Add row",exact:true})).toHaveCount(0);
  await expect(ep.getByRole("button",{name:"Save view",exact:true})).toHaveCount(0);
  await edit(ep).click();await draft(ep).fill("Editor saved text");
  const firstPatch=patchResponse(ep);await submit(ep).click();
  const first=await firstPatch;assert.equal(first.status(),200);
  const committed=await first.json();
  assert.equal(committed.recordId,row.recordId);assert.equal(committed.previousVersion,1);
  assert.equal(committed.version,2);assert.equal(committed.updatedBy,editor.identity.accountId);
  await expect(ep.getByText("Row updated.",{exact:true})).toBeVisible(options);
  await expect(grid(ep).getByRole("cell",{name:"Editor saved text",exact:true})).toBeVisible(options);
  assert.equal((await canonical()).cells[created.fieldId],"Editor saved text");
  await ep.screenshot({path:join(evidence,"native-row-editor-saved.png")});
  console.log("NATIVE_ROW_EDITOR_SAVE_PASS");

  // Check durability while the Editor is still the latest writer, before
  // any Owner patch can conceal an attribution or persistence regression.
  stage="Editor revision 2 survives same-store authority restart";
  const beforeRestart=await canonical();
  assert.equal(beforeRestart.id,row.recordId);assert.equal(beforeRestart.version,2);
  assert.equal(beforeRestart.cells[created.fieldId],"Editor saved text");
  const originalRoot=storeRoot,originalPid=backend.child.pid;
  await ep.goto("about:blank");await vp.goto("about:blank");
  // snapshot gracefully closes the old authority, opens the same durable
  // Jazz store independently for read-only inspection, then starts a new
  // authority. The ordinary Owner view deliberately omits writer metadata.
  const persisted=await snapshot(board,op);
  assert.equal(storeRoot,originalRoot);assert.notEqual(backend.child.pid,originalPid);
  assert.equal(persisted.typedRecords.length,1);
  const stored=persisted.typedRecords[0];
  assert.equal(stored.id,row.recordId);assert.equal(stored.datasetId,created.datasetId);
  assert.equal(stored.version,2);assert.equal(stored.updatedBy,editor.identity.accountId);
  assert.equal(stored.cells[created.fieldId],"Editor saved text");
  assert.ok(persisted.typedPatchReceipts.some(x=>x.id===committed.receiptId));
  assert.ok(persisted.typedPatchEvents.some(x=>x.id===committed.eventId));
  await opened(op);await allRows(op).click();
  await expect(grid(op)).toHaveAttribute("data-dataset-id",created.datasetId,options);
  await expect(grid(op).locator("[data-record-id]")).toHaveAttribute("data-record-id",row.recordId,options);
  await expect(grid(op).getByRole("cell",{name:"Editor saved text",exact:true})).toBeVisible(options);
  assert.deepEqual(await canonical(),beforeRestart);
  await edit(op).click();
  await expect(op.getByText("Saved value at revision 2",{exact:true})).toBeVisible(options);
  await op.screenshot({path:join(evidence,"native-row-owner-after-restart.png")});
  await op.getByRole("button",{name:"Cancel edit",exact:true}).click();
  assert.deepEqual(await canonical(),beforeRestart,"Owner inspection must not mutate the row");
  const restart={sameStore:true,oldAuthorityExited:true,newAuthority:true,
    recordId:stored.id,datasetId:stored.datasetId,version:stored.version,
    value:stored.cells[created.fieldId],writer:stored.updatedBy,editorAttributionPreserved:true,
    receiptPreserved:true,eventPreserved:true,ownerNativeDataConfirmed:true};
  await save("native-row-editor-restart-trace",restart);
  console.log("NATIVE_ROW_EDITOR_RESTART_PASS");
  await vp.goto(url);
  await opened(ep);await allRows(ep).click();
  await expect(grid(ep).getByRole("cell",{name:"Editor saved text",exact:true})).toBeVisible(options);

  stage="two authenticated sessions conflict on the same row";
  await edit(ep).click();await draft(ep).fill("Unsaved Editor draft");
  await opened(op);await allRows(op).click();await edit(op).click();
  await draft(op).fill("Owner concurrent change");
  const secondPatch=patchResponse(op);await submit(op).click();
  const second=await secondPatch;assert.equal(second.status(),200);
  const winner=await second.json();
  assert.equal(winner.previousVersion,2);assert.equal(winner.version,3);
  assert.equal(winner.updatedBy,owner.identity.accountId);
  await expect(grid(op).getByRole("cell",{name:"Owner concurrent change",exact:true})).toBeVisible(options);
  await ep.bringToFront();const stalePatch=patchResponse(ep);await submit(ep).click();
  const stale=await stalePatch;assert.equal(stale.status(),409);
  assert.equal((await stale.json()).error,"VERSION_CONFLICT");
  await expect(ep.getByText(/Another session changed this row/)).toBeVisible(options);
  await expect(draft(ep)).toHaveValue("Unsaved Editor draft");
  await expect(submit(ep)).toBeDisabled();
  await expect(grid(ep).getByRole("cell",{name:"Owner concurrent change",exact:true})).toBeVisible(options);
  const after=await canonical();
  assert.equal(after.id,row.recordId);assert.equal(after.version,3);
  assert.equal(after.cells[created.fieldId],"Owner concurrent change");
  await ep.screenshot({path:join(evidence,"native-row-conflict-draft.png")});
  await edit(ep).click();
  await expect(draft(ep)).toHaveValue("Unsaved Editor draft");
  await expect(submit(ep)).toBeEnabled(options);
  await expect(ep.getByText("Saved value at revision 3",{exact:true})).toBeVisible(options);
  assert.deepEqual(await canonical(),after,"review is not a write");
  await ep.screenshot({path:join(evidence,"native-row-conflict-review.png")});
  console.log("NATIVE_ROW_CONFLICT_DRAFT_PASS");
  stage="row editing denied Viewer and downgraded Editor";
  assert.equal((await api(vp,"records/rows/patch",{...payload,expected_version:3,request_id:randomUUID()})).status,403);
  await diagnostics.step(op,"Owner downgrade Editor: bring board to front",null,()=>op.bringToFront());
  await diagnostics.step(op,"Owner downgrade Editor: dismiss Data with Escape",null,()=>op.keyboard.press("Escape"));
  const share=op.getByRole("button",{name:"Share this board"});
  await diagnostics.step(op,"Owner downgrade Editor: click Share this board",share,()=>share.click());
  const role=op.getByRole("dialog").getByRole("listitem").filter({hasText:editor.identity.accountId.slice(0,8)}).getByRole("combobox");
  await diagnostics.step(op,"Owner downgrade Editor: confirm role selector is member",role,()=>expect(role).toHaveValue("member",options));
  const confirmDowngrade=diagnostics.acceptNextDialog(op,"Owner downgrade Editor: accept confirmation dialog");
  const downgraded=op.waitForResponse(r=>r.url().endsWith("/members/role")&&r.request().method()==="POST");
  // Observe the response promise immediately, even if the control itself times out.
  void downgraded.catch(()=>{});
  await diagnostics.step(op,"Owner downgrade Editor: select Viewer",role,()=>role.selectOption("viewer"));
  await confirmDowngrade();
  await diagnostics.step(op,"Owner downgrade Editor: verify role response",null,async()=>assert.equal((await downgraded).status(),200));
  await diagnostics.step(ep,"Downgraded Editor: verify denied row write",null,async()=>{
    assert.equal((await api(ep,"records/rows/patch",{...payload,expected_version:3,request_id:randomUUID()})).status,403);
  });
  assert.deepEqual(await canonical(),after);
  await save("native-row-edit-trace",{recordId:row.recordId,firstVersion:1,editorVersion:2,winnerVersion:3,
    editorSaved:true,editorWriterConfirmed:true,restart,otherWriterConfirmed:true,conflictStatus:409,
    otherValuePreserved:true,draftRetained:true,explicitReviewRequired:true,viewerDenied:403,downgradedDenied:403,
    oldQaPatchDisabled:true,editorOwnerRoutesDenied:true,engine:browser.version()});
  console.log("NATIVE_ROW_EDITING_PASS");
}

async function runNarrowChrome(board,owner){
  const page=owner.page, results=[];
  const hit=async(locator,atLeft=false)=>locator.evaluate((el,left)=>{
    const r=el.getBoundingClientRect();
    const x=left?r.left+Math.min(8,r.width/2):r.left+r.width/2;
    return el.contains(document.elementFromPoint(x,r.top+r.height/2));
  },atLeft);
  const inside=(r,width)=>r.x>=-1&&r.x+r.width<=width+1;
  const overlaps=(a,b)=>a.x<b.x+b.width-1&&a.x+a.width>b.x+1&&a.y<b.y+b.height-1&&a.y+a.height>b.y+1;
  // The same Jazz-enabled bundle must still render the signed-out local layout.
  const localContext=await browser.newContext({viewport:{width:360,height:850},ignoreHTTPSErrors:true,serviceWorkers:"block"});
  try{
    stage="signed-out local board with long title at 360 CSS px";
    const local=await localContext.newPage();
    await local.goto(origin+"/local");
    assert.equal((await api(local,"me")).body.signedIn,false);
    assert.equal(await local.evaluate(()=>innerWidth),360);
    const group=local.getByRole("list",{name:"On this device"});
    await group.getByText("New Board",{exact:true}).click();
    await expect(local).toHaveURL(/\/local\/.+/,options);
    const boardUrl=local.url(),longTitle="Long local board title for narrow mobile viewport acceptance";
    await local.goto(origin+"/local");
    await group.getByRole("heading",{name:"Untitled board"}).dispatchEvent("dblclick");
    const input=group.getByRole("textbox");
    await input.fill(longTitle);await input.press("Enter");
    await expect(group.getByText(longTitle,{exact:true})).toBeVisible(options);
    await local.goto(boardUrl);
    const title=local.getByRole("navigation",{name:"Breadcrumb"}).getByText(longTitle,{exact:true});
    const badge=local.getByText("On device",{exact:true});
    const toolbar=local.getByRole("toolbar",{name:"Board toolbar"});
    for(const c of [title,badge,toolbar])await expect(c).toBeVisible(options);
    await expect(local.getByRole("button",{name:"Sign out",exact:true})).toHaveCount(0,options);
    const rects=await Promise.all([title,badge,toolbar].map(c=>c.boundingBox()));
    assert.ok(rects.every(r=>r&&inside(r,360)),"local controls outside viewport");
    for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++)assert.ok(!overlaps(rects[i],rects[j]),"local controls overlap");
    await local.screenshot({path:join(evidence,"local-long-title-360.png"),animations:"disabled"});
    await toolbar.getByRole("button",{name:"More actions",exact:true}).click();
    await expect(local.getByRole("menu")).toBeVisible(options);
    await local.screenshot({path:join(evidence,"local-more-360.png"),animations:"disabled"});
    await local.keyboard.press("Escape");
    await expect(local.getByRole("menu")).toHaveCount(0,options);
    await save("local-chrome-360-trace",{width:360,signedIn:false,longTitle:true,noOverlap:true,menuOpened:true,menuDismissed:true,engine:browser.version()});
    console.log("LOCAL_LONG_TITLE_360_PASS");
  }finally{await localContext.close();}
  for(const lang of ["en","ru"]){
    if(lang==="ru"){
      await page.goto(origin+"/settings");
      await page.getByRole("combobox",{name:"Interface language"}).selectOption("ru");
      const change=page.waitForResponse(r=>r.url().endsWith("/account/preferences")&&r.request().method()==="PATCH");
      await page.getByRole("button",{name:"Save locale preference",exact:true}).click();
      assert.equal((await change).status(),200);
    }
    for(const width of [430,360,1440]){
      stage="board chrome "+lang+" "+width;
      await page.setViewportSize({width,height:850});
      await page.goto(origin+"/boards/"+board);
      await expect(page.locator("html")).toHaveAttribute("lang",lang,options);
      const back=page.getByRole("link",{name:/^← (Boards|Доски)$/});
      const logout=page.getByRole("button",{name:lang==="ru"?"Выйти":"Sign out",exact:true});
      const data=page.getByRole("button",{name:lang==="ru"?"Открыть данные доски":"Open board Data"});
      const share=page.getByRole("button",{name:lang==="ru"?"Поделиться":"Share this board"});
      const toolbar=page.getByRole("toolbar",{name:"Board toolbar"});
      const controls=[back,logout,data,share,toolbar];
      for(const control of controls)await expect(control).toBeVisible(options);
      await page.screenshot({path:join(evidence,"chrome-"+lang+"-"+width+".png"),animations:"disabled"});
      const rects=await Promise.all(controls.map(c=>c.boundingBox()));
      assert.ok(rects.every(r=>r&&inside(r,width)),"board chrome extends beyond viewport");
      for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++)assert.ok(!overlaps(rects[i],rects[j]),"board controls overlap: "+i+"/"+j);
      for(const control of controls.slice(0,4))await expect.poll(()=>hit(control),options).toBe(true);
      const more=toolbar.getByRole("button",{name:lang==="ru"?"Другие действия":"More actions",exact:true});
      await more.scrollIntoViewIfNeeded();
      await expect.poll(()=>hit(more),options).toBe(true);
      if(width===360){
        assert.equal(await page.evaluate(()=>innerWidth),360);
        const change=toolbar.getByRole("button",{name:"Change view"});
        await change.click();
        await page.getByRole("menuitem",{name:"Files",exact:true}).click();
        await expect(change).toContainText("Files",options);
        await change.click();
        await page.getByRole("menuitem",{name:"Board",exact:true}).click();
        await expect(change).toContainText("Board",options);
        await more.click();
        await expect(page.getByRole("menu")).toBeVisible(options);
        await page.screenshot({path:join(evidence,"more-menu-"+lang+"-360.png"),animations:"disabled"});
        await page.keyboard.press("Escape");
        await expect(page.getByRole("menu")).toHaveCount(0,options);
      }
      if(width===430){
        const label=lang==="ru"?"Другие действия":"More actions";
        const labels=lang==="ru"?["Значки","Изображения","Вложенная доска","Документ","Песочница кода","Апплет"]:["Icons","Images","Sub-board","Document","Code sandbox","Applet"];
        await more.hover();
        await expect(page.getByRole("tooltip")).toHaveText(label,options);
        await page.screenshot({path:join(evidence,"more-tooltip-"+lang+"-430.png"),animations:"disabled"});
        await more.focus();
        await more.press("Enter");
        const menu=page.getByRole("menu");
        await expect(menu).toBeVisible(options);
        const items=menu.getByRole("menuitem");
        await expect(items).toHaveCount(6);
        for(let i=0;i<labels.length;i++)await expect(items.nth(i).locator("span").first()).toHaveText(labels[i],options);
        await expect(items.nth(0)).toContainText("G");
        await expect(items.nth(1)).toContainText("I");
        const bounds=await menu.boundingBox();
        assert.ok(bounds&&inside(bounds,width)&&bounds.y>=0&&bounds.y+bounds.height<=850,"overflow menu outside viewport");
        await page.screenshot({path:join(evidence,"more-menu-"+lang+"-430.png"),animations:"disabled"});
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0,options);
        await expect(more).toBeFocused();
      }
      await data.click();
      const sheet=page.locator('[data-slot="sheet-title"]');
      await expect(sheet).toBeVisible(options);
      await expect.poll(()=>hit(sheet,true),options).toBe(true);
      await page.screenshot({path:join(evidence,"data-"+lang+"-"+width+".png"),animations:"disabled"});
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0,options);
      await share.click();
      const dialog=page.locator('[data-slot="dialog-title"]');
      await expect(dialog).toBeVisible(options);
      await expect.poll(()=>hit(dialog,true),options).toBe(true);
      await page.screenshot({path:join(evidence,"share-"+lang+"-"+width+".png"),animations:"disabled"});
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0,options);
      results.push({lang,width,controlsInside:true,noOverlap:true,controlsReachable:true,modalTitlesReachable:true});
    }
  }
  await save("sashai-narrow-chrome-trace",{profile:"persistent local HTTPS",qaFlags:false,results});
  console.log("SASHAI_NARROW_CHROME_PASS",JSON.stringify(results));
}

async function runPresentation(board,owner,recipient){
  const op=owner.page,rp=recipient.page,boardUrl=origin+"/boards/"+board;
  const scope="board:read board:write table:create";
  const setLocale=async(page,value,language)=>{
    const oldLanguage=await page.locator("html").getAttribute("lang");
    const russian=oldLanguage==="ru";
    const change=page.waitForResponse(r=>r.url().endsWith("/account/preferences")&&r.request().method()==="PATCH");
    await page.getByRole("combobox",{name:russian?"Язык интерфейса":"Interface language"}).selectOption(value);
    await page.getByRole("button",{name:russian?"Сохранить язык":"Save locale preference",exact:true}).click();
    const response=await change;assert.equal(response.status(),200);
    const saved=await response.json();assert.equal(saved.locale,value==="ru"?"ru-RU":"en");
    await expect(page.locator("html")).toHaveAttribute("lang",language,options);
    await expect(page.getByText(language==="ru"?"Язык сохранён.":"Locale preference saved.",{exact:true})).toBeVisible(options);
    return saved;
  };
  stage="English title and profile; select Russian";
  await op.goto(origin+"/boards");
  await expect(op).toHaveTitle("SashAI");
  await expect(op.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content","SashAI");
  await expect(op.getByRole("link",{name:"Account settings"})).toBeVisible(options);
  assert.match(owner.identity.name,/^SashAI /);
  await op.screenshot({animations:"disabled",path:join(evidence,"boards-en.png")});
  await op.goto(origin+"/settings");
  await expect(op.getByLabel("Preferred locale (BCP 47)")).toHaveValue("en");
  await op.screenshot({animations:"disabled",path:join(evidence,"settings-en.png")});
  const russian=await setLocale(op,"ru","ru");
  await expect(op.getByLabel("Предпочитаемый язык (BCP 47)")).toHaveValue("ru-RU");
  await expect(op.getByText("Профиль",{exact:true})).toBeVisible();
  await op.screenshot({animations:"disabled",path:join(evidence,"settings-ru.png")});
  await op.reload();
  await expect(op.locator("html")).toHaveAttribute("lang","ru",options);
  await expect(op.getByLabel("Предпочитаемый язык (BCP 47)")).toHaveValue("ru-RU");
  // Independent account remains English; no origin-wide locale cache.
  await rp.goto(origin+"/settings");await expect(rp.getByLabel("Preferred locale (BCP 47)")).toHaveValue("en");
  await expect(rp.locator("html")).toHaveAttribute("lang","en");
  stage="Russian real OAuth and scoped table create";
  const consent=await authorize(owner,board,scope,"SashAI presentation RU","ru");
  const client=await connect(consent);
  assert.equal(await listed(client),true);
  const command=args(board,randomUUID(),"Presentation table");
  const created=success(await invoke(client,command));assert.equal(created.replayed,false);
  const open=async(page,lang)=>{
    await page.goto(boardUrl);
    await expect(page.locator("html")).toHaveAttribute("lang",lang,options);
    await page.getByRole("button",{name:lang==="ru"?"Открыть данные доски":"Open board Data"}).click();
    const data=page.getByRole("region",{name:lang==="ru"?"Данные доски":"Board Data"});
    await expect(data.getByRole("heading",{name:"Presentation table",exact:true})).toBeVisible(options);
    await data.getByRole("button",{name:lang==="ru"?"Открыть сохранённое представление All rows":"Open saved view All rows"}).click();
    const table=page.getByRole("table",{name:lang==="ru"?"Записи сохранённого представления":"Saved view records"});
    await expect(table).toHaveAttribute("data-dataset-id",created.datasetId);
    await expect(table).toHaveAttribute("data-view-id",created.defaultViewId);
    await expect(table.getByRole("columnheader",{name:"Title",exact:true})).toHaveAttribute("data-field-id",created.fieldId);
    return {data,table};
  };
  let {data,table}=await open(op,"ru");
  const rowValue="Demo — исходный текст";
  const rowResponse=op.waitForResponse(r=>r.url().endsWith("/records/rows/create")&&r.request().method()==="POST");
  await data.getByLabel("Новая строка: Title",{exact:true}).fill(rowValue);
  await data.getByRole("button",{name:"Добавить строку",exact:true}).click();
  const added=await rowResponse;assert.equal(added.status(),201);
  const row=await added.json();assert.equal(added.request().postDataJSON().value,rowValue);
  assert.equal(added.request().postDataJSON().dataset_id,created.datasetId);
  await expect(table.getByRole("cell",{name:rowValue,exact:true})).toBeVisible(options);
  await expect(data.getByText("Найдено записей: 1",{exact:true})).toBeVisible();
  await data.getByLabel("Название сохранённого представления",{exact:true}).fill("Demo items");
  await data.getByLabel("Title начинается с",{exact:true}).fill("Demo");
  const savedResponse=op.waitForResponse(r=>r.url().endsWith("/records/views/create")&&r.request().method()==="POST");
  await data.getByRole("button",{name:"Сохранить представление",exact:true}).click();
  const saved=await savedResponse;assert.equal(saved.status(),201);const view=(await saved.json()).viewId;
  await expect(table).toHaveAttribute("data-view-id",view);
  await expect(table.getByRole("cell",{name:rowValue,exact:true})).toBeVisible();
  await op.screenshot({animations:"disabled",path:join(evidence,"data-ru.png")});
  await op.keyboard.press("Escape");
  stage="Russian Share and copied link, independent English recipient";
  await op.getByRole("button",{name:"Поделиться",exact:true}).click();
  await expect(op.getByRole("region",{name:"Ссылки на сохранённые представления"})).toBeVisible(options);
  await op.screenshot({animations:"disabled",path:join(evidence,"share-ru-header.png")});
  const group=op.getByRole("group",{name:"Поделиться представлением Demo items"});
  const shareResponse=op.waitForResponse(r=>r.url().endsWith("/records/views/share")&&r.request().method()==="POST");
  await group.getByRole("button",{name:"Создать ссылку на представление",exact:true}).click();
  const shareReply=await shareResponse;assert.equal(shareReply.status(),201);const share=await shareReply.json();
  await group.getByRole("button",{name:"Копировать ссылку на представление",exact:true}).click();
  await expect(group.getByText("Ссылка на представление скопирована.",{exact:true})).toBeVisible(options);
  const copied=await op.evaluate(()=>navigator.clipboard.readText());
  const u=new URL(copied);assert.equal(u.pathname,"/shared-view/"+board+"/"+created.datasetId+"/"+view);
  assert.equal(new URLSearchParams(u.hash.slice(1)).get("share"),share.shareToken);
  await group.scrollIntoViewIfNeeded();
  await op.screenshot({animations:"disabled",path:join(evidence,"share-ru.png")});
  await op.keyboard.press("Escape");
  await rp.goto(copied,{waitUntil:"domcontentloaded"});
  await expect(rp.locator("html")).toHaveAttribute("lang","en");
  await expect(rp.getByRole("table",{name:"Saved view records"}).getByRole("cell",{name:rowValue,exact:true})).toBeVisible(options);
  assert.deepEqual((await api(rp,"boards")).body.boards,[]);
  stage="restart with Russian preserved; read exact unchanged objects";
  await rp.goto("about:blank");
  const before=await snapshot(board,op);
  assert.deepEqual(counts(before),{...one,typedViews:2});
  assert.deepEqual(before.typedRecords.map(x=>x.cells[created.fieldId]),[rowValue]);
  await op.goto(origin+"/settings");
  await expect(op.locator("html")).toHaveAttribute("lang","ru",options);
  await expect(op.getByLabel("Предпочитаемый язык (BCP 47)")).toHaveValue("ru-RU");
  await op.screenshot({animations:"disabled",path:join(evidence,"settings-ru-after-restart.png")});
  ({data,table}=await open(op,"ru"));
  await expect(table.getByRole("cell",{name:rowValue,exact:true})).toBeVisible();
  await op.screenshot({animations:"disabled",path:join(evidence,"data-ru-after-restart.png")});
  await op.keyboard.press("Escape");
  stage="switch back to English and observe English consent";
  await op.goto(origin+"/settings");
  await expect(op.locator("html")).toHaveAttribute("lang","ru",options);
  const english=await setLocale(op,"en","en");
  await op.reload();
  await expect(op.getByLabel("Preferred locale (BCP 47)")).toHaveValue("en");
  await expect(op.locator("html")).toHaveAttribute("lang","en");
  const englishConsent=await authorize(owner,board,scope,"SashAI presentation EN","en");
  assert.equal(englishConsent.board,consent.board);
  ({data,table}=await open(op,"en"));
  await expect(table.getByRole("cell",{name:rowValue,exact:true})).toBeVisible();
  await op.screenshot({animations:"disabled",path:join(evidence,"data-en-restored.png")});
  await op.keyboard.press("Escape");
  await op.getByRole("button",{name:"Share this board"}).click();
  await expect(op.getByRole("region",{name:"Saved view links"})).toBeVisible();
  await op.screenshot({animations:"disabled",path:join(evidence,"share-en-restored.png")});
  await op.keyboard.press("Escape");
  assert.deepEqual(await snapshot(board,op),before);
  stage="unsupported locale fallback and account isolation";
  await op.goto(origin+"/settings");
  await expect(op.getByLabel("Preferred locale (BCP 47)")).toHaveValue("en");
  await op.getByLabel("Preferred locale (BCP 47)").fill("fr-FR");
  const unsupported=op.waitForResponse(r=>r.url().endsWith("/account/preferences")&&r.request().method()==="PATCH");
  await op.getByRole("button",{name:"Save locale preference"}).click();
  assert.equal((await unsupported).status(),200);
  await expect(op.getByText("Locale preference saved.",{exact:true})).toBeVisible();
  await op.reload();
  await expect(op.getByLabel("Preferred locale (BCP 47)")).toHaveValue("fr-FR");
  await expect(op.locator("html")).toHaveAttribute("lang","en");
  await op.getByRole("combobox",{name:"Interface language"}).selectOption("en");
  await op.getByRole("button",{name:"Save locale preference"}).click();
  await expect(op.getByText("Locale preference saved.",{exact:true})).toBeVisible();
  assert.equal((await api(op,"account/profile")).body.locale,"en");
  await rp.goto(copied,{waitUntil:"domcontentloaded"});
  await expect(rp.getByRole("table",{name:"Saved view records"}).getByRole("cell",{name:rowValue,exact:true})).toBeVisible();
  await rp.screenshot({animations:"disabled",path:join(evidence,"recipient-en.png")});
  await rp.goto(origin+"/settings");
  await expect(rp.getByLabel("Preferred locale (BCP 47)")).toHaveValue("en");
  await setLocale(rp,"ru","ru");
  await rp.goto(copied,{waitUntil:"domcontentloaded"});
  await expect(rp.locator("html")).toHaveAttribute("lang","ru",options);
  await expect(rp.getByRole("heading",{name:"Общее сохранённое представление",exact:true})).toBeVisible(options);
  await expect(rp.getByRole("table",{name:"Записи сохранённого представления"}).getByRole("cell",{name:rowValue,exact:true})).toBeVisible(options);
  await rp.screenshot({animations:"disabled",path:join(evidence,"recipient-ru.png")});
  assert.equal((await api(op,"account/profile")).body.locale,"en");
  await save("sashai-presentation-trace",{profile:"persistent local HTTPS",qaFlags:false,oneBoard:true,oneStore:true,
    title:"SashAI",mobileTitle:"SashAI",newAccountBrand:"SashAI",scope:scope.split(" "),board,created,viewId:view,rowId:row.recordId,rowValue,
    russian:{locale:russian.locale,version:russian.version,reload:true,restart:true,settings:true,data:true,share:true,consent:true},
    english:{locale:english.locale,version:english.version,restored:true,reload:true,data:true,share:true,consent:true},
    unsupportedLocaleFallback:true,independentAccountEnglish:true,recipientRussian:true,ownerEnglishWhileRecipientRussian:true,unchangedUserContent:true,unchangedCatalogAfterRestart:true,
    actualClipboard:true,exactConsentScopesBothLanguages:true,counts:counts(before),installedClientTested:false,publicDeployment:false});
  console.log("SASHAI_PRESENTATION_PASS",JSON.stringify({board,datasetId:created.datasetId,viewId:view,counts:counts(before),russian:russian.locale,english:english.locale}));
}


/** Backup/restore of a beta.5 store, not another alpha.69 upgrade proof.
 * Same origin and authenticator, distinct private directory, no live peers.
 * Uses the documented copy helper and direct Node start command. */
async function runRestoreRehearsal(board,owner,recipient){
  const op=owner.page,rp=recipient.page,boardUrl=origin+"/boards/"+board;
  const open=async()=>{
    await op.goto(boardUrl);
    await op.getByRole("button",{name:"Open board Data"}).click();
    const data=op.getByRole("region",{name:"Board Data"});
    await expect(data).toBeVisible(options);
    return data;
  };
  stage="restore fixture seed native table and row";
  let data=await open();
  await data.getByLabel("Table name",{exact:true}).fill("Restore rehearsal");
  const createdResponse=op.waitForResponse(r=>r.url().endsWith("/records/tables/create")&&r.request().method()==="POST");
  await data.getByRole("button",{name:"Create table",exact:true}).click();
  const reply=await createdResponse;assert.equal(reply.status(),201);
  const created=await reply.json();
  await expect(grid(op)).toHaveAttribute("data-dataset-id",created.datasetId,options);
  const rowValue="Beta.5 stopped-store restore";
  const rowResponse=op.waitForResponse(r=>r.url().endsWith("/records/rows/create")&&r.request().method()==="POST");
  await data.getByLabel("New row Title",{exact:true}).fill(rowValue);
  await data.getByRole("button",{name:"Add row",exact:true}).click();
  const rowReply=await rowResponse;assert.equal(rowReply.status(),201);
  const row=await rowReply.json();
  await expect(grid(op).getByRole("cell",{name:rowValue,exact:true})).toBeVisible(options);
  await expect(grid(op).locator("[data-record-id]")).toHaveAttribute("data-record-id",row.recordId);
  await rp.goto("about:blank");
  const before=await snapshot(board,op);assert.deepEqual(counts(before),one);
  assert.equal(before.typedRecords[0].updatedBy,owner.identity.accountId);
  assert.equal(before.typedRecords[0].id,row.recordId);
  assert.equal(before.typedCatalogReceipts[0].id,created.receiptId);
  assert.equal(before.typedPatchReceipts[0].id,row.receiptId);

  // Hold a real authenticated canvas read stream open through SIGTERM.
  // This is a separate fetch so the browser's automatic reconnection cannot
  // hide whether the original response actually ended.
  stage="restore with live native read stream";
  await op.goto(boardUrl);
  const stream=await op.evaluate(async boardId=>{
    const response=await fetch("/patchboard-private/api/canvas/stream?board_id="+encodeURIComponent(boardId),
      {headers:{Accept:"text/event-stream"},signal:AbortSignal.timeout(60000)});
    const reader=response.body.getReader();
    window.restoreProbeReader=reader;
    let snapshot="";
    const decoder=new TextDecoder();
    while(!snapshot.includes("event: snapshot")){
      const chunk=await reader.read();
      if(chunk.done)break;
      snapshot+=decoder.decode(chunk.value,{stream:true});
    }
    return {status:response.status,contentType:response.headers.get("content-type"),
      snapshot:snapshot.includes("event: snapshot")};
  },board);
  assert.equal(stream.status,200);assert.match(stream.contentType,/text\/event-stream/);assert.equal(stream.snapshot,true);
  const original=storeRoot,bundle=join(root,"backup"),restored=join(root,"restored");
  const helper=join(patchboard,"scripts/stopped-store-copy.mjs");
  const copy=(operation,src,dst)=>{
    const line=execFileSync(process.execPath,[helper,operation,src,dst],{encoding:"utf8"});
    assert.match(line,/^STOPPED_STORE_COPY_PASS /);
    return JSON.parse(line.trim().slice("STOPPED_STORE_COPY_PASS ".length));
  };
  stage="refuse live-store backup";
  const liveDestination=join(root,"must-not-copy-live");
  assert.throws(()=>execFileSync(process.execPath,[helper,"backup",original,liveDestination],{stdio:"pipe"}),error=>String(error.stderr).includes("Store may be open"));
  await assert.rejects(()=>access(liveDestination),error=>error.code==="ENOENT");
  stage="graceful stop and verified complete backup";
  const start=performance.now();await stopClosedStore();
  const stoppedAt=performance.now();
  // Server exit and stream EOF must precede the stopped-store copy.
  assert.equal(await op.evaluate(async()=>{
    const reader=window.restoreProbeReader;
    for(;;){const chunk=await reader.read();if(chunk.done)return true;}
  }),true);
  await op.goto("about:blank");
  const backup=copy("backup",original,bundle);
  stage="restore new private directory and verify bytes";
  const restoreStart=performance.now(),restore=copy("restore",bundle,restored);
  const copyComplete=performance.now();
  assert.equal(restore.files,backup.files);assert.equal(restore.bytes,backup.bytes);
  storeRoot=restored;
  stage="start beta.5 from restored root";
  await startBackend("1","1","1");
  const healthy=performance.now();
  stage="same Owner passkey and same data after restore";
  // Re-authenticate the copied Owner, not just reuse the restored cookie.
  await op.goto(origin+"/boards");
  await op.getByRole("button",{name:"Sign out",exact:true}).click();
  await expect(op).toHaveURL(origin+"/signin",options);
  await op.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
  await expect(op).toHaveURL(origin+"/boards",options);
  const identity=(await api(op,"me")).body;
  assert.equal(identity.id,owner.identity.id);assert.equal(identity.accountId,owner.identity.accountId);
  await op.getByRole("button",{name:/Persistent catalog rehearsal/}).click();
  await op.getByRole("button",{name:"Open board Data"}).click();
  await op.getByRole("button",{name:"Open saved view All rows",exact:true}).click();
  await expect(grid(op)).toHaveAttribute("data-dataset-id",created.datasetId,options);
  await expect(grid(op)).toHaveAttribute("data-view-id",created.defaultViewId);
  await expect(grid(op).getByRole("columnheader",{name:"Title"})).toHaveAttribute("data-field-id",created.fieldId);
  await expect(grid(op).locator("[data-record-id]")).toHaveAttribute("data-record-id",row.recordId);
  await expect(grid(op).getByRole("cell",{name:rowValue,exact:true})).toBeVisible(options);
  await expect(op.getByText("1 matching records",{exact:true})).toBeVisible();
  const recovered=performance.now();
  await op.screenshot({path:join(evidence,"restore-native-grid.png")});
  const after=await snapshot(board,op);assert.deepEqual(after,before);
  stage="restore negative controls";
  assert.throws(()=>execFileSync(process.execPath,[helper,"restore",bundle,restored],{stdio:"pipe"}),error=>String(error.stderr).includes("EEXIST"));
  const altered=join(root,"altered-backup");
  await cp(bundle,altered,{recursive:true,errorOnExist:true,force:false});
  await writeFile(join(altered,"store","jazz","store-id"),"synthetic tamper control");
  const invalidDestination=join(root,"must-not-restore-corrupt");
  assert.throws(()=>execFileSync(process.execPath,[helper,"restore",altered,invalidDestination],{stdio:"pipe"}),error=>String(error.stderr).includes("Backup integrity verification failed"));
  await assert.rejects(()=>access(invalidDestination),error=>error.code==="ENOENT");
  const times={gracefulStopMs:Math.round(stoppedAt-start),backupMs:backup.elapsedMs,verifiedRestoreMs:restore.elapsedMs,
    restoreCopyWallMs:Math.round(copyComplete-restoreStart),restoreToHealthyMs:Math.round(healthy-restoreStart),
    restoreToOwnerGridMs:Math.round(recovered-restoreStart),stopToOwnerGridMs:Math.round(recovered-start)};
  const result={boardId:board,datasetId:created.datasetId,fieldId:created.fieldId,viewId:created.defaultViewId,recordId:row.recordId,
    catalogReceiptId:created.receiptId,catalogEventId:created.eventId,rowReceiptId:row.receiptId,rowEventId:row.eventId,
    rowValue,counts:counts(after),sameOwner:true,sameStoreContents:true,verifiedBytes:restore.bytes,verifiedFiles:restore.files,
    liveCanvasStreamClosed:true,liveCopyRejected:true,alteredCopyRejected:true,existingDestinationRejected:true,originalKeptStopped:true,qaFlags:false,publicEndpoint:false,times};
  await save("stopped-store-restore-trace",result);
  console.log("STOPPED_STORE_RESTORE_PASS",JSON.stringify(result));
}

async function runPaginationFixture(paginationOwner,paginationBoard,closePages=[]){
    const ids=Array.from({length:501},()=>randomUUID());
    await Promise.all([...closePages,paginationOwner.page].map(page=>page.goto("about:blank")));
    stage="pagination: seed known IDs in closed disposable store";
    const template=JSON.parse(await readFile(join(patchboard,"packages/jazz-schema/canvas-note-templates.json"),"utf8")).rectangle;
    await offline(async db=>{
      const tx=await db.serializableTransaction(tx=>{
        ids.forEach((id,index)=>{
          const payload=structuredClone(template);
          Object.assign(payload,{id,graphUid:paginationBoard,label:{markdown:"Fixture "+index},content:{markdown:"Synthetic note"}});
          payload.properties.nodePosition.position={x:(index%25)*400,y:Math.floor(index/25)*260};
          tx.insert(app.canvasEntities,{boardId:paginationBoard,kind:"node",payload,version:1,updatedBy:paginationOwner.identity.accountId},{id});
        });
      });
      await tx.wait({timeoutMs:10000});
    });
    stage="pagination: compare real native agent and external MCP";
    await navigateStyled(paginationOwner.page,origin+"/boards");
    await expect(paginationOwner.page.getByRole("button",{name:"Create board",exact:true})).toBeVisible(options);
    const pagination=await canvasPaginationProof({owner:paginationOwner,board:paginationBoard,origin,expectedIds:ids,authorize,connect,success});
    await writeFile(join(evidence,"diagnostics","canvas-pagination-result.json"),JSON.stringify(pagination,null,2));
  return pagination;
}

let stage="startup",newsletterFixture;
try{
  if(wave68Reauth)env.PATCHBOARD_ACCOUNT_DELETION_REAUTH_ENABLED="1";
  if(wave67Billing||wave72QuotaToolbar)Object.assign(env,{VITE_BILLING_ENABLED:"1",PATCHBOARD_JAZZ_BILLING_SUMMARY_ENABLED:"1",STRIPE_SECRET_KEY:"sk_test_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",STRIPE_PRICE_BASIC_MONTHLY:"price_fixture_basic",STRIPE_PRICE_PLUS_MONTHLY:"price_fixture_plus",APP_BASE_URL:origin});
  if(wave75Managed||wave66Newsletter||process.argv.includes("--wave65-newsletter")){newsletterFixture=await startNewsletterFixture();Object.assign(env,newsletterFixture.env)}
  await execute("pnpm",["auth:migrate:private"],patchboard);
  await startBackend(presentation||restoreRehearsal||narrowChrome||passiveNote||rowEditing||sharedMiniAppState?"1":"0",presentation||restoreRehearsal||narrowChrome||passiveNote||sharedMiniAppState?"1":"0",presentation||restoreRehearsal||narrowChrome||passiveNote?"1":"0");await startFrontend();
  const pwaArgs=pwaLaunchArgs();
  browser=await chromium.launch(helium?{headless:false,executablePath:"/Applications/Helium.app/Contents/MacOS/Helium",args:["--no-first-run","--no-default-browser-check","--disable-background-networking",...pwaArgs]}:{headless:true,args:pwaArgs});
  const owner=await account("Owner",wave89Continuity||wave88Continuity||wave87Continuity||wave86Continuity||wave85Continuity||wave84Continuity||wave83Continuity||wave79ServiceRun||wave78Restart||offlineNote||threadRetry||process.argv.includes("--two-child-adoption")||process.argv.includes("--two-folder-adoption")||process.argv.includes("--nested-folder-adoption")||process.argv.includes("--local-board-adoption")||process.argv.includes("--document-adoption")||process.argv.includes("--image-adoption")||process.argv.includes("--mixed-adoption")||process.argv.includes("--mixed-adoption-tail")||process.argv.includes("--mixed-two-note-adoption")||process.argv.includes("--offline-board-reader")||process.argv.includes("--offline-image-reader")),other=(assistant||typedAssistant||narrowChrome)?null:await account(passiveNote||rowEditing||offlineNote||sharedMiniAppState?"Editor":"Second account"),op=owner.page,np=other?.page;
  if(other)assert.notEqual(owner.identity.id,other.identity.id);
  stage="create native board: submit and verify POST 201";
  const createdBoard=op.waitForResponse(r=>r.url().endsWith("/api/boards")&&r.request().method()==="POST");
  await op.getByLabel("Create a board",{exact:true}).fill("Persistent catalog rehearsal");
  await op.getByRole("button",{name:"Create board",exact:true}).click();
  const response=await createdBoard;assert.equal(response.status(),201);
  const board=(await response.json()).board_id;
  stage="navigate to new board and wait for Share";
  await op.goto(origin+"/boards/"+board);
  await expect(op.getByRole("button",{name:"Share this board"})).toBeVisible(options);
  if(!typedAssistant&&!presentation&&!restoreRehearsal&&!narrowChrome&&!passiveNote&&!rowEditing&&!sharedMiniAppState){
  stage="verify disabled typed profile";
  const create={board_id:board,request_id:randomUUID(),name:"Persistent table",primary_field_name:"Title",default_view_name:"All rows"};
  assert.equal((await api(op,"records/tables/create",create)).status,404);
  assert.equal((await api(op,"records/views?board_id="+board)).status,404);
  await expect(op.getByRole("button",{name:"Open board Data"})).toHaveCount(0);
  }
  if(!typedAssistant&&!assistant&&!narrowChrome&&!passiveNote&&!offlineNote&&!sharedMiniAppState){
    stage="offline snapshot of newly created board";
    if(uiRegressions)await np.goto("about:blank");
    const initialSnapshot=await snapshot(board,op);
    stage="assert empty typed storage";
    assert.deepEqual(counts(initialSnapshot),zero);
  }

  if(captionExport){
    assert.ok(helium,"Combined caption export requires installed Helium");
    stage="combined caption export and text inset";
    await canvasCaptionExportProof({owner,board,origin,authorize,connect,success,save,evidence});
  }else if(uiRegressions){
    stage="restore authenticated pages after offline snapshot";
    await navigateStyled(op,origin+"/boards/"+board);
    await expect(op.getByRole("button",{name:"Share this board"})).toBeVisible(options);
    await navigateStyled(np,origin+"/boards");
    await expect(np.getByRole("button",{name:"Create board",exact:true})).toBeVisible(options);
    stage="workspace UI regressions: authorize and start scenarios";
    const results=await uiRegressionProof({board,owner,viewer:other,origin,authorize,connect,success,api,diagnostics,capture:async(name,page)=>page.screenshot({path:join(evidence,name+".png"),animations:"disabled"})});
    await writeFile(join(evidence,"diagnostics","ui-regression-result.json"),JSON.stringify(results,null,2));
    assert.equal(results.length,12);assert.ok(results.every(r=>r.status==="PASS"),"See ui-regression-result.json");
    stage="atomic diagram MCP parity and deleted-folder recovery";
    const diagramOwner=await account("Diagram Owner"),diagramEditor=await account("Diagram Editor");
    const diagrams=await answerDiagramFollowupProof({owner:diagramOwner,editor:diagramEditor,origin,authorize,connect,success,api,diagnostics});
    await writeFile(join(evidence,"diagnostics","answer-diagram-followup-result.json"),JSON.stringify(diagrams,null,2));
    stage="pagination: create a fresh account and board";
    const paginationOwner=await account("Pagination Owner");
    const fresh=await api(paginationOwner.page,"boards",{title:"Fresh 501-ID fixture"});
    assert.equal(fresh.status,201);
    await runPaginationFixture(paginationOwner,fresh.body.board_id,[op,np,diagramOwner.page,diagramEditor.page]);
  }else if(typedAssistant){
    stage="typed assistant QA profile";
    await nativeTypedDataProof({board,owner,origin,authorize,connect,success,api});
  }else if(assistant){
    stage="legacy compatibility and stopped-store migration";
    const nativeLegacy=await api(op,"note",{board_id:board,text:"Legacy native note",request_id:randomUUID()});
    assert.equal(nativeLegacy.status,201);
    const legacyGrant=await authorize(owner,board,"board:read board:write","Legacy compatibility rehearsal");
    const legacyClient=await connect(legacyGrant);
    const request={board_id:board,text:"Legacy MCP note",request_id:randomUUID()};
    const legacyMcp=success(await legacyClient.callTool({name:"create_note",arguments:request}));
    const originalLegacy=success(await legacyClient.callTool({name:"read_board",arguments:{board_id:board}}));
    assert.equal(originalLegacy.notes.length,2);
    await legacyClient.close();
    await op.goto("about:blank");
    await stopClosedStore();
    const migrate=(mode,hash)=> {
      const result=execFileSync(process.execPath,["--import","tsx","src/legacy-note-migration-cli.ts",
        mode,join(storeRoot,"jazz"),board,owner.identity.accountId,...(hash?[hash]:[])],
        {cwd:join(patchboard,"apps/server"),env:{...process.env,SASHAI_LEGACY_MIGRATION_OFFLINE:"1"},encoding:"utf8"});
      const report=result.split("\n").find(line=>line.startsWith("LEGACY_MIGRATION_REPORT "));
      assert.ok(report,"Migration CLI report missing");
      return JSON.parse(report.slice("LEGACY_MIGRATION_REPORT ".length));
    };
    const plan=migrate("plan");
    assert.equal(plan.counts.create,2);assert.equal(plan.created,0);
    const imported=migrate("apply",plan.planHash);
    assert.equal(imported.created,2);assert.equal(imported.collisions,0);
    const replay=migrate("apply",migrate("plan").planHash);
    assert.equal(replay.created,0);assert.equal(replay.counts.already_imported,2);
    await startBackend();
    const restarted=await connect(legacyGrant);
    assert.deepEqual(success(await restarted.callTool({name:"create_note",arguments:request})),legacyMcp);
    assert.deepEqual(success(await restarted.callTool({name:"read_board",arguments:{board_id:board}})),originalLegacy);
    await restarted.close();
    stage="native assistant parity and migrated note readback";
    await nativeAssistantProof({board,owner,viewer:await account("Assistant Viewer"),origin,authorize,connect,success,api,
      importedLegacyId:legacyMcp.note_id});
    console.log("NATIVE_LEGACY_MIGRATION_PASS",JSON.stringify({legacyNativeAndMcpCreate:true,offlineCli:true,imported:2,secondRunDuplicates:0,originalReceiptReplay:true,exactNativeMcpReadback:true}));
  }else if(offlineNote){
    if(offlineNoteConflict)await runOfflineNoteConflictProof({owner,editor:other,board,origin,api,authorize,connect,success,save,evidence,diagnostics,restartOwner:()=>restartOwnerProfile(owner)});
    else await runOfflineNoteProof({owner,editor:other,board,origin,api,authorize,connect,success,save,evidence,restartOwner:()=>restartOwnerProfile(owner)});
  }else if(rowEditing){
    await runNativeRowEditing(board,owner,other,await account("Viewer"));
  }else if(sharedMiniAppState){
    stage="independent shared mini-app state";
    await sharedMiniAppStateProof({owner,editor:other,viewer:await account("Viewer"),board,origin,api,save});
  }else if(passiveNote){
    stage="three-client passive note";
    await runPassiveNoteProof({owner,editor:other,viewer:await account("Viewer"),board,origin,api,save,evidence,diagnostics,browser:helium?"installed Helium "+browser.version():browser.version()});
  }else if(narrowChrome){
    const wave60Folders=async()=>{
      const adopter=await account("Wave60 Adoption Owner",true),viewer=await account("Wave60 Adoption Viewer");
      stage="Wave60 empty folder adoption";
      await emptyFolderAdoptionProof({owner:adopter,viewer,origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(adopter)});
      stage="Wave60 three-child adoption";
      await localBoardAdoptionProof({owner:adopter,viewer,origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(adopter),nestedFolder:true,threeChildren:true});
    };
    if(wave136){
      assert.ok(helium,"Wave136 requires installed Helium");
      stage="Wave136 actual local nested linked two-note promotion";
      await wave136NestedLinkedAdoptionProof({owner,viewer:await account("Wave136 independent nested linked Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
      stage="Wave136 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      for(const path of ["POST assistant/threads","POST assistant/threads/mutate","POST boards/adopt/verify-documents"])assert.equal(routes[path],undefined);
      for(const path of ["POST canvas/patch","POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
      await save("wave136-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE136_AUTHORITY_PASS");
    }else if(wave135){
      assert.ok(helium,"Wave135 requires installed Helium");
      stage="Wave135 actual local linked two-note promotion";
      await wave135LinkedTwoNoteAdoptionProof({owner,viewer:await account("Wave135 independent linked two-note Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
      stage="Wave135 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      for(const path of ["POST assistant/threads","POST assistant/threads/mutate","POST boards/adopt/verify-documents"])assert.equal(routes[path],undefined);
      for(const path of ["POST canvas/patch","POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
      await save("wave135-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE135_AUTHORITY_PASS");
    }else if(wave134){
      assert.ok(helium,"Wave134 requires installed Helium");
      stage="Wave134 actual local multi-connector folder promotion";
      await wave134MultiConnectorAdoptionProof({owner,viewer:await account("Wave134 independent multi-connector Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
      stage="Wave134 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      for(const path of ["POST assistant/threads","POST assistant/threads/mutate","POST boards/adopt/verify-documents"])assert.equal(routes[path],undefined);
      for(const path of ["POST canvas/patch","POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
      await save("wave134-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE134_AUTHORITY_PASS");
    }else if(wave133){
      assert.ok(helium,"Wave133 requires installed Helium");
      stage="Wave133 actual local linked folder promotion";
      await wave133LinkedFolderAdoptionProof({owner,viewer:await account("Wave133 independent linked folder Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
      stage="Wave133 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      for(const path of ["POST assistant/threads","POST assistant/threads/mutate","POST boards/adopt/verify-documents"])assert.equal(routes[path],undefined);
      for(const path of ["POST canvas/patch","POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
      await save("wave133-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE133_AUTHORITY_PASS");
    }else if(wave132){
      assert.ok(helium,"Wave132 requires installed Helium");
      stage="Wave132 actual local linked board promotion";
      await wave132LinkedBoardAdoptionProof({owner,viewer:await account("Wave132 independent Sheet Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
      stage="Wave132 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      for(const path of ["POST assistant/threads","POST assistant/threads/mutate","POST boards/adopt/verify-documents"])assert.equal(routes[path],undefined);
      for(const path of ["POST canvas/patch","POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
      await save("wave132-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE132_AUTHORITY_PASS");
    }else if(wave131){
      assert.ok(helium,"Wave131 requires installed Helium");
      stage="Wave131 actual local mixed-depth Sheet promotion";
      await wave131SheetTreeAdoptionProof({owner,viewer:await account("Wave131 independent Sheet Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
      stage="Wave131 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      for(const path of ["POST assistant/threads","POST assistant/threads/mutate","POST boards/adopt/verify-documents"])assert.equal(routes[path],undefined);
      for(const path of ["POST canvas/patch","POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
      await save("wave131-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE131_AUTHORITY_PASS");
    }else if(wave130){
      assert.ok(helium,"Wave130 requires installed Helium");
      stage="Wave130 actual local sibling Sheet promotion";
      await wave130SiblingSheetAdoptionProof({owner,viewer:await account("Wave130 independent Sheet Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
      stage="Wave130 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],4);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],2);
      for(const path of ["POST assistant/threads","POST assistant/threads/mutate","POST boards/adopt/verify-documents"])assert.equal(routes[path],undefined);
      for(const path of ["POST canvas/patch","POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
      await save("wave130-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE130_AUTHORITY_PASS");
    }else if(wave129){
      assert.ok(helium,"Wave129 requires installed Helium");
      stage="Wave129 actual local nested Sheet promotion";
      await wave129NestedSheetAdoptionProof({owner,viewer:await account("Wave129 independent Sheet Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
      stage="Wave129 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      for(const path of ["POST assistant/threads","POST assistant/threads/mutate","POST boards/adopt/verify-documents"])assert.equal(routes[path],undefined);
      for(const path of ["POST canvas/patch","POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
      await save("wave129-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE129_AUTHORITY_PASS");
    }else if(wave128){
      assert.ok(helium,"Wave128 requires installed Helium");
      stage="Wave128 actual local Sheet subpage promotion";
      await wave128SheetSubpageAdoptionProof({owner,viewer:await account("Wave128 independent Sheet Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
      stage="Wave128 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      for(const path of ["POST assistant/threads","POST assistant/threads/mutate","POST boards/adopt/verify-documents"])assert.equal(routes[path],undefined);
      for(const path of ["POST canvas/patch","POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
      await save("wave128-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE128_AUTHORITY_PASS");
    }else if(wave127){
      assert.ok(helium,"Wave127 requires installed Helium");
      stage="Wave127 atomic guarded nested Sheet leaf";
      owner.offlineCdp=undefined;
      await wave126OfflineSheetPageProof({owner,viewer:await account("Wave127 independent Sheet Viewer"),board,boardTitle:"Persistent catalog rehearsal",origin,api,authorize,connect,success,save,restartOwner:value=>restartOwnerProfile(owner,value),lostAck:true});
      stage="Wave127 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      for(const path of ["POST boards/adopt","POST boards/adopt/reconcile","POST boards/adopt/verify-capture","POST assistant/threads","POST assistant/threads/mutate"])assert.equal(routes[path],undefined);
      assert.equal(report.canonicalBrowserRequests["POST canvas/patch"],2);
      for(const path of ["POST assistant-web","POST assistant-code","POST assistant-local-document-parser"])assert.equal(report.canonicalBrowserRequests[path],undefined);
      await save("wave127-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE127_AUTHORITY_PASS");
    }else if(wave126){
      assert.ok(helium,"Wave126 requires installed Helium");
      stage="Wave126 offline nested Sheet leaf";
      owner.offlineCdp=undefined;
      await wave126OfflineSheetPageProof({owner,viewer:await account("Wave126 independent Sheet Viewer"),board,boardTitle:"Persistent catalog rehearsal",origin,api,authorize,connect,success,save,restartOwner:value=>restartOwnerProfile(owner,value)});
      stage="Wave126 two nested PDFs and preserved text edits";
      await wave126FolderPdfTextProof({owner,viewer:await account("Wave126 independent PDF Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner),markAction:audit.markAction});
      stage="Wave126 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      assert.equal(routes["POST assistant/threads"],undefined);assert.equal(routes["POST assistant/threads/mutate"],undefined);
      assert.equal(report.canonicalBrowserRequests["POST canvas/patch"],1);
      assert.equal(report.canonicalBrowserRequests["POST assistant-web"],undefined);
      assert.equal(report.canonicalBrowserRequests["POST assistant-code"],undefined);
      await save("wave126-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE126_AUTHORITY_PASS");
    }else if(wave125){
      assert.ok(helium,"Wave125 requires installed Helium");
      stage="Wave125 offline Sheet conflict recovery";
      owner.offlineCdp=undefined;
      await wave125OfflineSheetPageProof({owner,peer:await account("Wave125 competing Sheet Editor"),viewer:await account("Wave125 independent Sheet Viewer"),board,boardTitle:"Persistent catalog rehearsal",origin,api,authorize,connect,success,save,restartOwner:value=>restartOwnerProfile(owner,value)});
      stage="Wave125 two nested PDF note edits";
      await wave125FolderPdfTextProof({owner,viewer:await account("Wave125 independent PDF Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner),markAction:audit.markAction});
      stage="Wave125 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      assert.equal(routes["POST assistant/threads"],undefined);assert.equal(routes["POST assistant/threads/mutate"],undefined);
      assert.equal(report.canonicalBrowserRequests["POST canvas/patch"],3);
      assert.equal(report.canonicalBrowserRequests["POST assistant-web"],undefined);
      assert.equal(report.canonicalBrowserRequests["POST assistant-code"],undefined);
      await save("wave125-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE125_AUTHORITY_PASS");
    }else if(wave124){
      assert.ok(helium,"Wave124 requires installed Helium");
      stage="Wave124 offline existing Sheet page";
      owner.offlineCdp=undefined;
      await wave124OfflineSheetPageProof({owner,viewer:await account("Wave124 independent Sheet Viewer"),board,boardTitle:"Persistent catalog rehearsal",origin,api,authorize,connect,success,save,restartOwner:value=>restartOwnerProfile(owner,value)});
      stage="Wave124 nested PDF caption and body adoption";
      await wave124FolderPdfTextProof({owner,viewer:await account("Wave124 independent PDF Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner),markAction:audit.markAction});
      stage="Wave124 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      assert.equal(routes["POST assistant/threads"],undefined);assert.equal(routes["POST assistant/threads/mutate"],undefined);
      assert.equal(report.canonicalBrowserRequests["POST canvas/patch"],1);
      assert.equal(report.canonicalBrowserRequests["POST assistant-web"],undefined);
      assert.equal(report.canonicalBrowserRequests["POST assistant-code"],undefined);
      await save("wave124-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE124_AUTHORITY_PASS");
    }else if(wave123){
      assert.ok(helium,"Wave123 requires installed Helium");
      stage="Wave123 local Markdown and model continuity";
      const local=await wave111LocalDocumentProof({owner,origin,save,markAction:audit.markAction,settingsProof:true});
      stage="Wave123 preview-only local conversation";
      await wave123LocalPreviewProof({owner,origin,save,markAction:audit.markAction,...local});
      stage="Wave123 folder PDF body promotion";
      await wave123FolderPdfBodyProof({owner,viewer:await account("Wave123 independent Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner),markAction:audit.markAction});
      stage="Wave123 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],3);assert.equal(routes["POST boards/adopt/reconcile"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      assert.equal(routes["POST assistant/threads"],undefined);assert.equal(routes["POST assistant/threads/mutate"],undefined);
      assert.equal(report.canonicalBrowserRequests["POST assistant-web"],1);
      await save("wave123-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE123_AUTHORITY_PASS");
    }else if(wave121){
      assert.ok(helium,"Wave121 requires installed Helium");
      stage="Wave121 local Markdown and model continuity";
      const local=await wave111LocalDocumentProof({owner,origin,save,markAction:audit.markAction,settingsProof:true});
      stage="Wave121 local interpreter";
      await wave121LocalCodeProof({owner,origin,save,markAction:audit.markAction,...local});
      const runner=JSON.parse(await readFile(join(storeRoot,"wave121-code-runner.json"),"utf8"));
      assert.equal(runner.executions,1);assert.deepEqual(runner.calls,["provider","create:python","run","destroy","dispose"]);
      assert.equal(runner.result.stdout,"42\n");assert.equal(runner.liveProvider,false);
      await save("wave121-code-runner-result",runner);
      stage="Wave121 nested PDF adoption";
      await wave121FolderPdfAdoptionProof({owner,viewer:await account("Wave121 independent Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner),markAction:audit.markAction});
      stage="Wave121 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],2);assert.equal(routes["POST boards/adopt/verify-capture"],1);
      assert.equal(routes["POST assistant/threads"],undefined);assert.equal(routes["POST assistant/threads/mutate"],undefined);
      assert.equal(report.canonicalBrowserRequests["POST assistant-code"],1);
      await save("wave121-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE121_AUTHORITY_PASS");
    }else if(wave120){
      assert.ok(helium,"Wave120 requires installed Helium");
      stage="Wave120 local Markdown and model continuity";
      const local=await wave111LocalDocumentProof({owner,origin,save,markAction:audit.markAction,settingsProof:true});
      stage="Wave120 configured search and consent-gated extraction";
      await wave120LocalFetchProof({owner,origin,save,markAction:audit.markAction,...local});
      stage="Wave120 three retained local conversations";
      const proof=await wave120ThreeConversationAdoptionProof({owner,viewer:await account("Wave120 independent Viewer"),browser,origin,api,authorize,connect,success,save,
        restartOwner:()=>restartOwnerProfile(owner),markAction:audit.markAction,attachAudit:audit.attach});
      stage="Wave120 actual persisted Jazz thread authority";
      let storeProof;
      await offline(async db=>{storeProof=await wave120TranscriptAuthority(db,proof)});
      await save("wave120-jazz-transcript-store-result",storeProof);
      stage="Wave120 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],2);
      assert.equal(routes["POST boards/adopt/verify-capture"],1);
      assert.equal(routes["POST assistant/threads"],undefined);
      assert.equal(routes["POST assistant/threads/mutate"],2);
      assert.ok(routes["GET assistant/threads/read"]>0);
      assert.equal(report.canonicalBrowserRequests["POST assistant-web"],2);
      await save("wave120-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0,canonicalThreadStore:storeProof});
      audit.assertClean();console.log("WAVE120_AUTHORITY_PASS");
    }else if(wave119){
      assert.ok(helium,"Wave119 requires installed Helium");
      stage="Wave119 two retained local conversations";
      const proof=await wave119TwoConversationAdoptionProof({owner,viewer:await account("Wave119 independent Viewer"),browser,origin,api,authorize,connect,success,save,
        restartOwner:()=>restartOwnerProfile(owner),markAction:audit.markAction,attachAudit:audit.attach});
      stage="Wave119 actual persisted Jazz thread authority";
      let storeProof;
      await offline(async db=>{storeProof=await wave119TranscriptAuthority(db,proof)});
      await save("wave119-jazz-transcript-store-result",storeProof);
      stage="Wave119 strict authority audit";
      const report=audit.report(),routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],2);
      assert.equal(routes["POST boards/adopt/verify-capture"],1);
      assert.equal(routes["POST assistant/threads"],undefined);
      assert.equal(routes["POST assistant/threads/mutate"],2);
      assert.ok(routes["GET assistant/threads/read"]>0);
      await save("wave119-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0,canonicalThreadStore:storeProof});
      audit.assertClean();console.log("WAVE119_AUTHORITY_PASS");
    }else if(wave117){
      assert.ok(helium,"Wave117 requires installed Helium");
      stage="Wave118 paged local raster and retained transcript adoption";
      const proof=await wave117PagedPdfAdoptionProof({owner,viewer:await account("Wave118 independent Viewer"),browser,origin,api,authorize,connect,success,save,
        restartOwner:()=>restartOwnerProfile(owner),markAction:audit.markAction,attachAudit:audit.attach});
      stage="Wave118 actual persisted Jazz transcript authority";
      let storeProof;
      await offline(async db=>{storeProof=await wave118TranscriptAuthority(db,proof)});
      await save("wave118-jazz-transcript-store-result",storeProof);
      stage="Wave118 strict authority audit";
      const report=audit.report();
      const routes=report.transcriptCanonicalRequests;
      assert.equal(routes["POST boards/adopt"],2);
      assert.equal(routes["POST boards/adopt/verify-capture"],1);
      assert.equal(routes["POST assistant/threads"],undefined);
      assert.equal(routes["POST assistant/threads/mutate"],2);
      assert.ok(routes["GET assistant/threads/read"]>0);
      await save("wave118-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0,canonicalThreadStore:storeProof});
      await save("wave117-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE117_AUTHORITY_PASS");console.log("WAVE118_AUTHORITY_PASS");
    }else if(wave116){
      assert.ok(helium,"Wave116 requires installed Helium");
      stage="Wave116 local Markdown and model continuity";
      const local=await wave111LocalDocumentProof({owner,origin,save,markAction:audit.markAction,settingsProof:true});
      stage="Wave116 local raster upload and search";
      await wave116LocalPdfProof({owner,origin,save,markAction:audit.markAction,...local});
      stage="Wave116 installed folder atomic title/body triple";
      await navigateStyled(owner.page,origin+"/boards");
      const boardTitle="Wave116 folder atomic title body triple";
      const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
      owner.offlineCdp=undefined;
      await folderPairTripleProof({owner,editor:await account("Wave116 geometry Editor"),viewer:await account("Wave116 geometry Viewer"),board:created.body.board_id,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      stage="Wave116 strict authority audit";
      const report=audit.report();await save("wave116-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE116_AUTHORITY_PASS");
    }else if(wave115){
      assert.ok(helium,"Wave115 requires installed Helium");
      stage="Wave115 local document and model continuity";
      const local=await wave111LocalDocumentProof({owner,origin,save,markAction:audit.markAction,settingsProof:true});
      stage="Wave115 configured local search";
      await wave115LocalConfiguredSearchProof({owner,origin,save,markAction:audit.markAction,...local});
      stage="Wave115 strict authority audit";
      const report=audit.report();await save("wave115-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE115_AUTHORITY_PASS");
    }else if(wave114){
      assert.ok(helium,"Wave114 requires installed Helium");
      stage="Wave114 installed folder caption triple";
      await navigateStyled(owner.page,origin+"/boards");
      const boardTitle="Wave114 folder caption triple";
      const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
      owner.offlineCdp=undefined;
      await folderCaptionTripleProof({owner,editor:await account("Wave114 geometry Editor"),viewer:await account("Wave114 geometry Viewer"),board:created.body.board_id,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      stage="Wave114 strict authority audit";
      const report=audit.report();await save("wave114-folder-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0});
      audit.assertClean();console.log("WAVE114_FOLDER_AUTHORITY_PASS");
    }else if(wave113){
      assert.ok(helium,"Wave113 requires installed Helium");
      stage="Wave113 supported synced code interpreter";
      await nativeCodeProof({owner,board,origin,api,save,evidence,diagnostics});
      audit.assertClean();
      stage="Wave113 local Markdown and model discovery";
      const local=await wave111LocalDocumentProof({owner,origin,save,markAction:audit.markAction,settingsProof:true});
      stage="Wave113 local tool execution and PDF readiness";
      await wave113LocalExecutionProof({owner,origin,save,markAction:audit.markAction,...local});
      stage="Wave113 strict legacy audit";
      const report=audit.report();
      await save("wave113-authority-result",{...report,legacyCutoverPassed:report.unexpected.length===0,
        localExecution:"wave113-local-execution-result.json",syncedCode:"native-code-result.json",priorPdfMcpEvidence:"Wave112 1892062b"});
      audit.assertClean();
      console.log("WAVE113_AUTHORITY_PASS");
    }else if(wave112Observe){
      assert.ok(helium,"Wave112 observation requires installed Helium");
      stage="Wave112 baseline local document and discovery observation";
      await wave111LocalDocumentProof({owner,origin,save,markAction:audit.markAction});
      await save("wave112-baseline-attribution",audit.report());
      console.log("WAVE112_BASELINE_ATTRIBUTION_COMPLETE");
    }else if(wave111){
      assert.ok(helium,"Wave111/112 requires installed Helium");
      stage="Wave111 raster readiness";
      await wave111OcrReadinessProof({owner,board,origin,api,save});
      stage="Wave111 PDF picker and actual parser";
      const uploaded=await wave111PdfUploadProof({owner,board,origin,api,save});
      stage="Wave111 PDF native and independent MCP citation/delete";
      await wave111PdfCitationProof({owner,viewer:await account("Wave111 PDF Viewer"),board,origin,api,authorize,connect,success,save,uploaded});
      stage="Wave111 folder caption/resize and competing body";
      await navigateStyled(owner.page,origin+"/boards");
      const boardTitle="Wave111 folder caption/resize";
      const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
      owner.offlineCdp=undefined;
      await folderCaptionResizeProof({owner,editor:await account("Wave111 geometry Editor"),viewer:await account("Wave111 geometry Viewer"),board:created.body.board_id,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      stage="Wave111 canonical Jazz request audit";
      const canonicalAudit=audit.report();
      await save("wave111-canonical-authority-result",canonicalAudit);
      audit.assertClean();
      stage="Wave111 local document picker and reopen";
      await wave111LocalDocumentProof({owner,origin,save,markAction:audit.markAction,settingsProof:wave112});
      stage="Wave111 full legacy request audit";
      const all=audit.report();
      if(wave112){
        await save("wave112-authority-result",{...all,canonicalJazzJourneyPassed:true,legacyCutoverPassed:all.unexpected.length===0,independentMcpDocumentSearchVerified:true,mcpEvidence:"wave111-pdf-citation-result.json"});
        audit.assertClean();
        console.log("WAVE112_AUTHORITY_PASS");
      }else{
      const metadata=all.unexpected.filter(row=>row.phase==="Wave111 local document picker and reopen"&&row.method==="GET"&&["/ai/models","/utils/services"].includes(row.serviceMetadataRoute));
      const otherLegacy=all.unexpected.filter(row=>!metadata.includes(row));
      await save("wave111-authority-result",{...all,canonicalJazzJourneyPassed:true,legacyCutoverPassed:all.unexpected.length===0,localLegacyServiceMetadata:metadata,otherLegacyRequests:otherLegacy,independentMcpDocumentSearchVerified:true,mcpEvidence:"wave111-pdf-citation-result.json"});
      audit.assertCoverage();
      assert.deepEqual(otherLegacy,[],"Unexpected legacy requests beyond the known local service metadata gap");
      if(all.unexpected.length===0){audit.assertClean();console.log("WAVE111_AUTHORITY_PASS");}
      else console.log("WAVE111_AUTHORITY_PARTIAL_LOCAL_SERVICE_METADATA",JSON.stringify(metadata));
      }
    }else if(wave110){
      assert.ok(helium,"Wave110 requires installed Helium");
      if(wave110Trading){
        stage="Wave110 actual stateless finance route and persisted attachments";
        const foreign=await account("Wave110 trading Viewer");
        await wave110TradingProof({owner,browser,foreign,board,origin,api,save,evidence,auditContext:(ctx,label)=>audit?.attach(ctx,label)});
      }
      if(wave110Caption){
        stage="Wave110 installed folder caption/move and competing body";
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave110 folder caption/move";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await folderCaptionMoveProof({owner,editor:await account("Wave110 geometry Editor"),viewer:await account("Wave110 geometry Viewer"),board:created.body.board_id,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }
      if(wave110Audit){
        stage="Wave110 audited board/image authority";
        const created=await api(owner.page,"boards",{title:"Wave110 canonical image board"});assert.equal(created.status,201);
        await imageAssetProof({owner,viewer:await account("Wave110 Image Viewer"),board:created.body.board_id,origin,api,authorize,connect,success,save,evidence,authority:true});
        stage="Wave110 audited account profile authority";
        await profileCutoverProof({owner,viewer:await account("Wave110 Profile Viewer"),board:created.body.board_id,origin,api,authorize,connect,save});
        stage="Wave110 legacy request audit";
        await save("wave110-authority-result",audit.report());
        audit.assertClean();
        console.log("WAVE110_AUTHORITY_PASS");
      }
    }else if(wave109){
      assert.ok(helium,"Wave109 requires installed Helium");
      if(wave109Image){
        stage="Wave109 canonical asset insertion and rendering";
        await imageAssetProof({owner,viewer:await account("Wave109 Image Viewer"),board,origin,api,authorize,connect,success,save,evidence,authority:true});
      }
      if(wave109Profile){
        stage="Wave109 account profile session transition";
        await profileSessionSwitchProof({owner,origin,api,save});
      }
    }else if(wave108){
      assert.ok(helium,"Wave108 requires installed Helium");
      if(wave108Chat){
        stage="Wave108 canonical board conversation authority";
        const foreign=await account("Wave108 foreign Viewer");
        const created=await api(owner.page,"boards",{title:"Wave108 canonical board"});
        assert.equal(created.status,201);
        await boardAuthorityProof({owner,browser,foreign,board:created.body.board_id,origin,api,save,evidence,restartOwner:()=>restartOwnerProfile(owner)});
      }
      if(wave108Nested){
        stage="Wave108 nested moved caption adoption";
        await nestedCaptionAdoptionProof({owner,viewer:await account("Wave108 Adoption Viewer"),origin,api,authorize,connect,success,save,evidence,restartOwner:()=>restartOwnerProfile(owner)});
      }
    }else if(wave107){
      assert.ok(helium,"Wave107 requires installed Helium");
      if(wave107Nested){
        stage="Wave107 two nested sibling moves";
        await twoNestedMoveAdoptionProof({owner,viewer:await account("Wave107 Adoption Viewer"),origin,api,authorize,connect,success,save,evidence,restartOwner:()=>restartOwnerProfile(owner)});
      }
      if(wave107Access){
        stage="Wave107 root access removal and re-invitation";
        const grantor=await account("Wave107 Board Owner"),boardTitle="Wave107 revoked root board";
        const created=await api(grantor.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await rootAccessRecoveryProof({owner,grantor,viewer:await account("Wave107 Recovery Viewer"),board:created.body.board_id,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }
    }else if(wave106){
      assert.ok(helium,"Wave106 requires installed Helium");
      if(wave106Nested){
        stage="Wave106 nested sibling promotion";
        await nestedMoveAdoptionProof({owner,viewer:await account("Wave106 Adoption Viewer"),origin,api,authorize,connect,success,save,evidence,restartOwner:()=>restartOwnerProfile(owner)});
      }
      if(wave106Access){
        stage="Wave106 folder access removal and re-invitation";
        const grantor=await account("Wave106 Board Owner"),boardTitle="Wave106 revoked folder board";
        const created=await api(grantor.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await folderAccessRecoveryProof({owner,grantor,viewer:await account("Wave106 Recovery Viewer"),board:created.body.board_id,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }
    }else if(wave105){
      assert.ok(helium,"Wave105 requires installed Helium");
      if(wave105Triple){
        stage="Wave105 installed folder triple";
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave105 folder triple";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await folderTripleProof({owner,editor:await account("Wave105 geometry Editor"),viewer:await account("Wave105 geometry Viewer"),board:created.body.board_id,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }
      if(wave105Links){
        stage="Wave105 three-connector independent revision";
        await navigateStyled(owner.page,origin+"/boards");
        const created=await api(owner.page,"boards",{title:"Wave105 linked revisions"});assert.equal(created.status,201);
        await threeConnectorProof({owner,viewer:await account("Wave105 linked revision Viewer"),board:created.body.board_id,origin,api,authorize,connect,success,save,evidence});
      }
    }else if(wave104){
      assert.ok(helium,"Wave104 requires installed Helium");
      if(wave104Size){
        stage="Wave104 installed folder resize/body and competing title";
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave104 folder resize/body";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await folderBodyResizeProof({owner,editor:await account("Wave104 geometry Editor"),viewer:await account("Wave104 geometry Viewer"),board:created.body.board_id,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }
      if(wave104Caption){
        stage="Wave104 moved child caption/body adoption";
        await multiRootManualMoveAdoptionProof({owner,viewer:await account("Wave104 Adoption Viewer"),origin,api,authorize,connect,success,save,evidence,restartOwner:()=>restartOwnerProfile(owner),threeMoves:true,movedBody:true,movedCaptions:true});
      }
    }else if(wave103){
      assert.ok(helium,"Wave103 requires installed Helium");
      if(wave103Provider){
        stage="Wave103 disposable model readiness only";
        await navigateStyled(owner.page,origin+"/boards");
        const created=await api(owner.page,"boards",{title:"Wave103 provider readiness"});assert.equal(created.status,201);
        await wave103ProviderReadiness({owner,board:created.body.board_id,origin,save});
      }
      if(wave103BodyMove){
        stage="Wave103 installed folder body/move and competing title";
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave103 folder body/move";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await folderBodyMoveProof({owner,editor:await account("Wave103 geometry Editor"),viewer:await account("Wave103 geometry Viewer"),board:created.body.board_id,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }
    }else if(wave102){
      assert.ok(helium,"Wave102 requires installed Helium");
      if(wave102Folder){
        stage="Wave102 installed folder pair and competing reparent";
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave102 folder pair";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await folderPairProof({owner,editor:await account("Wave102 geometry Editor"),viewer:await account("Wave102 geometry Viewer"),board:created.body.board_id,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }
      if(wave102Adoption){
        stage="Wave102 two moved body edits adoption";
        await multiRootManualMoveAdoptionProof({owner,viewer:await account("Wave102 Adoption Viewer"),origin,api,authorize,connect,success,save,evidence,restartOwner:()=>restartOwnerProfile(owner),threeMoves:true,movedBody:true,twoMovedBodies:true});
      }
    }else if(wave101){
      if(wave101Folder){
        assert.ok(helium,"Wave101 folder geometry requires installed Helium");
        stage="Wave101 installed folder-relative geometry";
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave101 folder geometry";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await folderGeometryProof({owner,viewer:await account("Wave101 geometry Viewer"),board:created.body.board_id,boardTitle,origin,api,authorize,connect,success,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }
      if(wave101Revision){
        stage="Wave101 native to MCP nested restoration replay";
        await navigateStyled(owner.page,origin+"/boards");
        const created=await api(owner.page,"boards",{title:"Wave101 cross-adapter revision"});assert.equal(created.status,201);
        await crossAdapterRestoreProof({owner,viewer:await account("Wave101 revision Viewer"),board:created.body.board_id,origin,api,authorize,connect,success,save,root});
      }
    }else if(wave100Revoke){
      stage="Wave100 independent OAuth disconnect drain and reconnect";
      await navigateStyled(owner.page,origin+"/boards");
      const created=await api(owner.page,"boards",{title:"Wave100 revoke drain"});assert.equal(created.status,201);
      await externalRevokeProof({owner,editor:await account("Wave100 drain Editor"),board:created.body.board_id,origin,api,authorize,connect,success,save,evidence,root});
    }else if(wave89Continuity){
      assert.ok(helium,"Wave89 proof requires installed Helium");
      const results=[];
      const sequence=async(conflict,keepCurrent=false,accountSwitch=false,downgradeOwner=null,geometryPending=false)=>{
        const creator=downgradeOwner??owner;
        await navigateStyled(creator.page,origin+"/boards");
        const title=downgradeOwner?"Wave90 three-save Viewer downgrade":geometryPending?"Wave90 pending text and stale geometry":accountSwitch?"Wave90 account switch rehearsal":keepCurrent?"Wave90 three-save Keep current":conflict?"Wave89 three-save conflict rehearsal":"Wave89 three-save replay rehearsal";
        const created=await api(creator.page,"boards",{title});assert.equal(created.status,201);
        const board=created.body.board_id;
        if(downgradeOwner){
          assert.notEqual(creator.identity.accountId,owner.identity.accountId);
          const invitation=await api(creator.page,"invite",{board_id:board,role:"editor"});assert.equal(invitation.status,201);
          const token=new URL(invitation.body.invite_url).searchParams.get("invite");assert.ok(token);
          await navigateStyled(owner.page,origin+"/boards");
          assert.equal((await api(owner.page,"join",{board_id:board,token})).status,200);
          const access=await api(owner.page,"canvas?board_id="+board);
          assert.equal(access.status,200);assert.equal(access.body.role,"member");
        }
        owner.offlineCdp=undefined;
        await offlineOrderedSequenceProof({owner,browser,board,origin,api,save,evidence,conflict,keepCurrent,accountSwitch,downgradeOwner,geometryPending,restartOwner:(offline,credential)=>restartOwnerProfile(owner,offline,credential)});
      };
      const journeys=[
        ["three-root manual UI promotion move",async()=>multiRootManualMoveAdoptionProof({owner,viewer:wave91IndependentAdoption?await account("Wave91 Adoption Viewer"):undefined,origin,api,authorize,connect,success,save,evidence,restartOwner:()=>restartOwnerProfile(owner)})],
        ["three-save ordered replay",()=>sequence(false)],
        ["three-save explicit conflict recovery",()=>sequence(true)],
        ["three-save Keep current",()=>sequence(true,true)],
      ];
      if(wave90AccountSwitch)journeys.push(["three-save account switch",()=>sequence(false,false,true)]);
      if(wave90DowngradeGeometry)journeys.push(
        ["three-save Viewer downgrade",async()=>sequence(false,false,false,await account("Wave90 independent board Owner"))],
        ["three-save stale geometry",()=>sequence(false,false,false,null,true)],
      );
      if(wave92MixedSequence)for(const order of ["text-first","position-first"])journeys.push(["mixed "+order,async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave92 mixed "+order;
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await offlineMixedSequenceProof({owner,browser,board:created.body.board_id,boardTitle,origin,api,save,evidence,order,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }]);
      if(wave93Apply)journeys.push(["Wave93 mixed Apply",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave93 mixed Apply";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await offlineMixedApplyProof({owner,competitor:await account("Wave93 independent Editor"),browser,board:created.body.board_id,boardTitle,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }]);
      if(wave93Adoption)journeys.push(["Wave93 two child adoption",async()=>multiRootManualMoveAdoptionProof({owner,
        viewer:await account("Wave93 Adoption Viewer"),origin,api,authorize,connect,success,save,evidence,restartOwner:()=>restartOwnerProfile(owner),twoMoves:true})]);
      if(wave93FullChat)journeys.push(["Wave93 board full chat",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const created=await api(owner.page,"boards",{title:"Wave93 board full chat"});assert.equal(created.status,201);
        await boardFullChatProof({owner,board:created.body.board_id,origin,api,save});
      }]);
      if(wave94Size)journeys.push(["Wave94 mixed resize Apply",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave94 mixed resize Apply";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await offlineMixedSizeProof({owner,competitor:await account("Wave94 independent resize Editor"),browser,board:created.body.board_id,boardTitle,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }]);
      if(wave94Revision)journeys.push(["Wave94 independent nested revision",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const created=await api(owner.page,"boards",{title:"Wave94 independent nested revision"});assert.equal(created.status,201);
        const board=created.body.board_id;
        const observer=await openNestedReader({owner,viewer:await account("Wave94 independent revision Viewer"),board,origin,api,authorize,connect,success});
        try{await nestedRevisionProof({owner,board,origin,api,save,observer})}finally{await observer.close()}
      }]);
      if(wave94Activity)journeys.push(["Wave94 independent Russian observation",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const created=await api(owner.page,"boards",{title:"Wave94 independent observation"});assert.equal(created.status,201);
        await externalActivityProof({owner,editor:await account("Wave94 independent MCP Editor"),board:created.body.board_id,origin,api,authorize,connect,success,save,evidence,root});
      }]);
      if(wave95Body)journeys.push(["Wave95 body position Apply",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave95 body position Apply";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await offlineBodyPositionProof({owner,competitor:await account("Wave95 competing Editor"),browser,board:created.body.board_id,boardTitle,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }]);
      if(wave95Web)journeys.push(["Wave95 confirmed web result",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const created=await api(owner.page,"boards",{title:"Wave95 confirmed web result"});assert.equal(created.status,201);
        const board=created.body.board_id;
        const reader=await openWebResultReader({owner,viewer:await account("Wave95 independent web Viewer"),board,origin,api,authorize,connect,success});
        try{await nativeWebResultProof({owner,board,origin,api,save,reader})}finally{await reader.close()}
      }]);
      if(wave96Body)journeys.push(["Wave96 resize-first body Apply",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave96 resize-first body Apply";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await offlineBodyResizeProof({owner,competitor:await account("Wave96 independent Editor"),browser,board:created.body.board_id,boardTitle,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }]);
      if(wave97Geometry)journeys.push(["Wave97 move resize Apply",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave97 move resize Apply";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await offlineMoveResizeProof({owner,competitor:await account("Wave97 independent Editor"),browser,board:created.body.board_id,boardTitle,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }]);
      if(wave97Adoption)journeys.push(["Wave97 three child adoption",async()=>multiRootManualMoveAdoptionProof({owner,
        viewer:await account("Wave97 Adoption Viewer"),origin,api,authorize,connect,success,save,evidence,restartOwner:()=>restartOwnerProfile(owner),threeMoves:true})]);
      if(wave98Triple)journeys.push(["Wave98 triple Apply",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave98 triple Apply";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await offlineTripleProof({owner,competitor:await account("Wave98 independent Editor"),browser,board:created.body.board_id,boardTitle,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }]);
      if(wave98Code)journeys.push(["Wave98 saved interpreter output",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const created=await api(owner.page,"boards",{title:"Wave98 saved interpreter output"});assert.equal(created.status,201);
        const board=created.body.board_id;
        const reader=await openCodeResultReader({owner,viewer:await account("Wave98 independent interpreter Viewer"),board,origin,api,authorize,connect,success});
        try{await nativeCodeResultProof({owner,board,origin,api,save,reader})}finally{await reader.close()}
      }]);
      if(wave99Adoption)journeys.push(["Wave99 move and body adoption",async()=>multiRootManualMoveAdoptionProof({owner,
        viewer:await account("Wave99 moved-body Viewer"),origin,api,authorize,connect,success,save,evidence,restartOwner:()=>restartOwnerProfile(owner),threeMoves:true,movedBody:true})]);
      if(wave99Recovery)journeys.push(["Wave99 cross-note recovery",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const boardTitle="Wave99 cross-note recovery";
        const created=await api(owner.page,"boards",{title:boardTitle});assert.equal(created.status,201);
        owner.offlineCdp=undefined;
        await offlineCrossNoteProof({owner,competitor:await account("Wave99 independent competing Editor"),browser,board:created.body.board_id,boardTitle,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
      }]);
      if(wave99Activity)journeys.push(["Wave99 external overlap",async()=>{
        await navigateStyled(owner.page,origin+"/boards");
        const created=await api(owner.page,"boards",{title:"Wave99 external overlap"});assert.equal(created.status,201);
        await externalOverlapProof({owner,editor:await account("Wave99 independent MCP Editor"),board:created.body.board_id,origin,api,authorize,connect,success,save,evidence,root});
      }]);
      for(const [name,run] of journeys.filter(([name])=>!wave99||name.startsWith("Wave99 ")).filter(([name])=>!wave98||name.startsWith("Wave98 ")).filter(([name])=>!wave97||name.startsWith("Wave97 ")).filter(([name])=>!wave96Body||name.startsWith("Wave96 ")).filter(([name])=>!wave95||name.startsWith("Wave95 ")).filter(([name])=>!wave94||name.startsWith("Wave94 ")).filter(([name])=>!wave93||name.startsWith("Wave93 ")).filter(([name])=>!wave92MixedSequence||name.startsWith("mixed ")).filter(([name])=>!wave90AccountSwitch||name==="three-save account switch").filter(([name])=>!wave90DowngradeGeometry||name==="three-save Viewer downgrade"||name==="three-save stale geometry").filter(([name])=>!process.argv.includes("--wave89-chain-only")||name.startsWith("three-save"))
        .filter(([name])=>!(process.argv.includes("--wave89-move-only")||wave91IndependentAdoption)||name==="three-root manual UI promotion move")){
        stage="Wave89 "+name;
        try{await run();results.push({name,passed:true})}
        catch(error){await diagnostics.failure(stage,error).catch(()=>{});results.push({name,passed:false,error:safeException(error)});console.error("WAVE89_JOURNEY_FAILURE",name,JSON.stringify(safeException(error)))}
      }
      await save("wave89-journeys",results);
      assert.ok(results.length > 0, "Wave89 selected no browser journeys");
      assert.ok(results.every(row=>row.passed),"Wave89 browser journey failed");
      console.log("WAVE89_LOCAL_CONTINUITY_PASS",JSON.stringify(results));
    }else if(wave88Continuity){
      assert.ok(helium,"Wave88 proof requires installed Helium");
      const results=[];
      const journeys=[
        ["manual UI promotion move",()=>manualFolderMoveAdoptionProof({owner,origin,api,save,evidence,restartOwner:()=>restartOwnerProfile(owner)})],
        ["explicit two-save conflict recovery",async()=>{
          await navigateStyled(owner.page,origin+"/boards");
          const created=await api(owner.page,"boards",{title:"Wave88 two-draft conflict rehearsal"});assert.equal(created.status,201);
          owner.offlineCdp=undefined;
          await offlineTitleChainConflictProof({owner,browser,board:created.body.board_id,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
        }],
      ];
      for(const [name,run] of journeys.filter(([name])=>!process.argv.includes("--wave88-chain-only")||name==="explicit two-save conflict recovery")
        .filter(([name])=>!process.argv.includes("--wave88-move-only")||name==="manual UI promotion move")){
        stage="Wave88 "+name;
        try{await run();results.push({name,passed:true})}
        catch(error){await diagnostics.failure(stage,error).catch(()=>{});results.push({name,passed:false,error:safeException(error)});console.error("WAVE88_JOURNEY_FAILURE",name,JSON.stringify(safeException(error)))}
      }
      await save("wave88-journeys",results);
      assert.ok(results.length > 0, "Wave88 selected no browser journeys");
      assert.ok(results.every(row=>row.passed),"Wave88 browser journey failed");
      console.log("WAVE88_LOCAL_CONTINUITY_PASS",JSON.stringify(results));
    }else if(wave87Continuity){
      assert.ok(helium,"Wave87 proof requires installed Helium");
      const results=[];
      const journeys=[
        ["sibling-safe promotion move",()=>siblingFolderMoveAdoptionProof({owner,origin,api,save,evidence,restartOwner:()=>restartOwnerProfile(owner)})],
        ["two ordered offline title/body saves",async()=>{
          await navigateStyled(owner.page,origin+"/boards");
          const created=await api(owner.page,"boards",{title:"Wave87 two offline saves rehearsal"});assert.equal(created.status,201);
          owner.offlineCdp=undefined;
          await offlineTitleChainProof({owner,browser,board:created.body.board_id,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
        }],
      ];
      for(const [name,run] of journeys.filter(([name])=>!process.argv.includes("--wave87-chain-only")||name==="two ordered offline title/body saves")
        .filter(([name])=>!process.argv.includes("--wave87-move-only")||name==="sibling-safe promotion move")){
        stage="Wave87 "+name;
        try{await run();results.push({name,passed:true})}
        catch(error){await diagnostics.failure(stage,error).catch(()=>{});results.push({name,passed:false,error:safeException(error)});console.error("WAVE87_JOURNEY_FAILURE",name,JSON.stringify(safeException(error)))}
      }
      await save("wave87-journeys",results);
      assert.ok(results.length > 0, "Wave87 selected no browser journeys");
      assert.ok(results.every(row=>row.passed),"Wave87 browser journey failed");
      console.log("WAVE87_LOCAL_CONTINUITY_PASS",JSON.stringify(results));
    }else if(wave86Continuity){
      assert.ok(helium,"Wave86 proof requires installed Helium");
      const results=[];
      const journeys=[
        ["nested title adoption",()=>nestedFolderTitleAdoptionProof({owner,origin,api,save,evidence,restartOwner:()=>restartOwnerProfile(owner)})],
        ["explicit offline geometry conflict resolution",async()=>{
          await navigateStyled(owner.page,origin+"/boards");
          const created=await api(owner.page,"boards",{title:"Wave86 geometry conflict rehearsal"});assert.equal(created.status,201);
          owner.offlineCdp=undefined;
          await offlineGeometryConflictResolutionProof({owner,browser,board:created.body.board_id,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
        }],
      ];
      for(const [name,run] of journeys.filter(([name])=>!process.argv.includes("--wave86-geometry-only")||name==="explicit offline geometry conflict resolution")
        .filter(([name])=>!process.argv.includes("--wave86-title-only")||name==="nested title adoption")){
        stage="Wave86 "+name;
        try{await run();results.push({name,passed:true})}
        catch(error){await diagnostics.failure(stage,error).catch(()=>{});results.push({name,passed:false,error:safeException(error)});console.error("WAVE86_JOURNEY_FAILURE",name,JSON.stringify(safeException(error)))}
      }
      await save("wave86-journeys",results);
      assert.ok(results.length > 0, "Wave86 selected no browser journeys");
      assert.ok(results.every(row=>row.passed),"Wave86 browser journey failed");
      console.log("WAVE86_LOCAL_CONTINUITY_PASS",JSON.stringify(results));
    }else if(wave85Continuity){
      assert.ok(helium,"Wave85 proof requires installed Helium");
      const results=[];
      const journeys=[
        ["nested hierarchy adoption",()=>nestedFolderHierarchyAdoptionProof({owner,origin,api,save,evidence,restartOwner:()=>restartOwnerProfile(owner)})],
        ["explicit offline conflict resolution",async()=>{
          await navigateStyled(owner.page,origin+"/boards");
          const created=await api(owner.page,"boards",{title:"Wave85 conflict resolution rehearsal"});assert.equal(created.status,201);
          owner.offlineCdp=undefined;
          await offlineConflictResolutionProof({owner,browser,board:created.body.board_id,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
        }],
      ];
      for(const [name,run] of journeys.filter(([name])=>!process.argv.includes("--wave85-conflict-only")||name==="explicit offline conflict resolution")
        .filter(([name])=>!process.argv.includes("--wave85-nested-only")||name==="nested hierarchy adoption")){
        stage="Wave85 "+name;
        try{await run();results.push({name,passed:true})}
        catch(error){await diagnostics.failure(stage,error).catch(()=>{});results.push({name,passed:false,error:safeException(error)});console.error("WAVE85_JOURNEY_FAILURE",name,JSON.stringify(safeException(error)))}
      }
      await save("wave85-journeys",results);
      assert.ok(results.length > 0, "Wave85 selected no browser journeys");
      assert.ok(results.every(row=>row.passed),"Wave85 browser journey failed");
      console.log("WAVE85_LOCAL_CONTINUITY_PASS",JSON.stringify(results));
    }else if(wave84Continuity){
      assert.ok(helium,"Wave84 proof requires installed Helium");
      const results=[];
      const journeys=[
        ["multi-folder adoption",()=>multiFolderAdoptionProof({owner,origin,api,save,evidence,restartOwner:()=>restartOwnerProfile(owner)})],
        ["offline title and body",async()=>{
          await navigateStyled(owner.page,origin+"/boards");
          const created=await api(owner.page,"boards",{title:"Wave84 paired offline rehearsal"});assert.equal(created.status,201);
          owner.offlineCdp=undefined;
          await offlineTitleBodyProof({owner,browser,board:created.body.board_id,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
        }],
        ["Wave83 four-child compatibility",()=>fourChildAdoptionProof({owner,origin,api,save,evidence,restartOwner:()=>restartOwnerProfile(owner)})],
        ["Wave83 title-only compatibility",async()=>{
          owner.offlineCdp=undefined;
          await offlineTitleProof({owner,browser,board,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)});
        }],
      ];
      for(const [name,run] of journeys.filter(([name])=>!process.argv.includes("--wave84-pair-only")||name==="offline title and body")){
        stage="Wave84 "+name;
        try{await run();results.push({name,passed:true})}
        catch(error){await diagnostics.failure(stage,error).catch(()=>{});results.push({name,passed:false,error:safeException(error)});console.error("WAVE84_JOURNEY_FAILURE",name,JSON.stringify(safeException(error)))}
      }
      await save("wave84-journeys",results);
      assert.ok(results.length > 0, "Wave84 selected no browser journeys");
      assert.ok(results.every(row=>row.passed),"Wave84 browser journey failed");
      console.log("WAVE84_LOCAL_CONTINUITY_PASS",JSON.stringify(results));
    }else if(wave83Continuity){
      assert.ok(helium,"Wave83 proof requires installed Helium");
      const results=[];
      for(const [name,run] of [
        ["four-child adoption",()=>fourChildAdoptionProof({owner,origin,api,save,evidence,restartOwner:()=>restartOwnerProfile(owner)})],
        ["offline title",()=>offlineTitleProof({owner,browser,board,origin,api,save,evidence,restartOwner:offline=>restartOwnerProfile(owner,offline)})],
      ].filter(([name])=>!process.argv.includes("--wave83-title-only")||name==="offline title")){
        stage="Wave83 "+name;
        try{await run();results.push({name,passed:true})}
        catch(error){await diagnostics.failure(stage,error).catch(()=>{});results.push({name,passed:false,error:safeException(error)});console.error("WAVE83_JOURNEY_FAILURE",name,JSON.stringify(safeException(error)))}
      }
      await save("wave83-journeys",results);
      assert.ok(results.length > 0, "Wave83 selected no browser journeys");
      assert.ok(results.every(row=>row.passed),"Wave83 browser journey failed");
      console.log("WAVE83_LOCAL_CONTINUITY_PASS",JSON.stringify(results));
    }else if(wave81Activity){
      stage="Wave81 local activity projection and observation UI";
      await activityUiProof({owner,board,origin,api,save,evidence});
    }else if(wave80Observation){
      stage="Wave80 local external MCP observation mode";
      await observationModeProof({owner,board,origin,api,save,evidence});
    }else if(wave79ServiceRun){
      stage="Wave79 shared managed model/web/code run correlation";
      await serviceRunProof({owner,board,origin,api,save,restartOwner:()=>restartOwnerProfile(owner)});
    }else if(wave78Restart){
      stage="Wave78 managed board/global origin recovery";
      await managedRestartProof({owner,board,origin,api,save,restartOwner:()=>restartOwnerProfile(owner)});
    }else if(wave76Denial){
      stage="Wave76 managed tier and quota denial";
      await managedDenialProof({owner,board,origin,api,save});
    }else if(wave75Managed){
      stage="Wave75 managed board/global chat and newsletter Mapify";
      await managedModelProof({owner,board,origin,api,save,fixture:newsletterFixture});
    }else if(process.argv.includes("--wave74-nested-revision")){
      stage="Wave74 native confirmed nested-folder restoration";
      await nestedRevisionProof({owner,board,origin,api,save});
    }else if(wave51GlobalOnly){
      stage="Wave 51 global attachment, fetch and account switch";
      await wave51GlobalProof({owner,board,origin,api,authorize,connect,success,save});
      if(process.argv.includes("--wave60-folder-adoption"))await wave60Folders();
      if(process.argv.includes("--wave59-revision-after-global")){
        stage="Wave59 independent two-connector MCP revision";
        const revisionOwner=await account("Wave59 Revision Owner");
        const created=await api(revisionOwner.page,"boards",{title:"Wave59 revision rehearsal"});
        assert.equal(created.status,201);
        await noteRevisionProof({owner:revisionOwner,viewer:await account("Wave59 Revision Viewer"),board:created.body.board_id,origin,api,authorize,connect,success,save});
      }
    }else if(wave51Closeout){
      const results=[];
      const run=async(name,fn)=>{
        stage="Wave 51 "+name;
        try{await fn();results.push({name,passed:true});}
        catch(error){results.push({name,passed:false,error:safeException(error)});console.error("WAVE51_JOURNEY_FAILURE",name,JSON.stringify(safeException(error)));}
      };
      const fresh=async(label)=>{
        const accountOwner=await account(label);
        const created=await api(accountOwner.page,"boards",{title:label});
        assert.equal(created.status,201);
        return {owner:accountOwner,board:created.body.board_id,viewer:await account(label+" Viewer")};
      };
      await run("global-attachment-fetch-account",()=>wave51GlobalProof({owner,board,origin,api,authorize,connect,success,save}));
      await run("response-actions",async()=>wave51ResponseActionsProof({...await fresh("Wave51 action"),origin,api,authorize,connect,success,save,evidence}));
      await run("ordinary-shape-paint",async()=>canvasOverviewEdgesProof({...await fresh("Wave51 overview"),origin,api,authorize,connect,success,save,evidence}));
      const summary={browser:helium?"Helium":"Chromium",results};
      await save("wave51-closeout-result",summary);
      await writeFile(join(evidence,"diagnostics","wave51-closeout-result.json"),JSON.stringify(summary,null,2));
      assert.ok(results.every(r=>r.passed),JSON.stringify(results));
    }else if(process.argv.includes("--wave64-combined")){
      stage="Wave64 Wave55 interruption notice regression";
      await wave55GlobalEditProof({owner,editor:await account("Wave64 conflict Editor"),viewer:await account("Wave64 conflict Viewer"),board,origin,api,authorize,connect,success,save,readDenials:()=>backend.denials});
      stage="Wave64 attached trace independent sign-in";
      await attachedTraceProof({owner,browser,board,origin,api,authorize,connect,success,save});
      stage="Wave64 global configured services";
      await globalServicesProof({owner:await account("Wave64 service account"),other:await account("Wave64 second account"),board,origin,api,save});
    }else if(process.argv.includes("--wave64-attached-trace")){
      stage="Wave64 attached trace independent sign-in";
      await attachedTraceProof({owner,browser,board,origin,api,authorize,connect,success,save});
    }else if(process.argv.includes("--wave64-global-services")){
      stage="Wave64 global configured services";
      await globalServicesProof({owner,other:await account("Wave64 second account"),board,origin,api,save});
    }else if(wave68Reauth){
      stage="Wave68 installed passkey deletion reauthentication";
      await wave68ReauthProof({owner,other:await account("Wave68 independent account"),browser,origin,api,save});
    }else if(wave72QuotaToolbar){
      stage="Wave72 seed disposable nested quota fixture";
      await op.goto("about:blank");
      const templates=JSON.parse(await readFile(join(patchboard,"packages/jazz-schema/canvas-note-templates.json"),"utf8"));
      const vault=randomUUID(),emptyFolder=randomUUID();
      const actorId=owner.identity.accountId;
      await offline(async db=>{
        const tx=await db.serializableTransaction(tx=>{
          const put=(id,type,x,y,parentId)=>{
            const payload=structuredClone(templates[type]??templates.rectangle);
            Object.assign(payload,{id,graphUid:board,version:1,label:{markdown:type==="folder"?(id===vault?"Quota vault":"Empty quota layer"):"Quota fixture "+type}});
            payload.style={...payload.style,type};
            if(parentId)payload.parentId=parentId;
            payload.properties.nodePosition.position={x,y};
            if(type==="applet")payload.content={markdown:'<Widget><div>Quota fixture</div></Widget>'};
            if(type==="code-sandbox"){
              payload.minWidth=400;payload.minHeight=220;
              payload.properties.nodeSize.size={width:400,height:220};
              delete payload.content;
            }
            tx.insert(app.canvasEntities,{boardId:board,kind:"node",payload,version:1,updatedBy:actorId},{id});
          };
          put(vault,"folder",0,0,null);put(emptyFolder,"folder",1000,0,null);
          for(let i=0;i<9;i++)put(randomUUID(),"applet",(i%5)*800,Math.floor(i/5)*500,vault);
          for(let i=0;i<29;i++)put(randomUUID(),"code-sandbox",(i%6)*500,1200+Math.floor(i/6)*300,vault);
        });await tx.wait({timeoutMs:10000});
      });
      stage="Wave72 real Helium toolbar and folder-wide quota guard";
      await quotaToolbarProof({owner,board,emptyFolder,origin,api,save});
    }else if(wave67Billing){
      stage="Wave67 billing summary, quota and OSS";
      await wave67BillingProof({owner,other:await account("Wave67 independent account"),origin,api,save,disableBilling:async()=>{await stop(backend);env.PATCHBOARD_JAZZ_BILLING_SUMMARY_ENABLED="0";await startBackend();}});
    }else if(wave66Newsletter){
      stage="Wave66 newsletter tracker and board actions";
      await newsletterActionsProof({owner,viewer:await account("Wave66 Viewer"),browser,board,origin,api,authorize,connect,success,save,fixture:newsletterFixture});
    }else if(process.argv.includes("--wave65-newsletter")){
      stage="Wave65 newsletter lifecycle";
      await newsletterProof({owner,other:await account("Wave65 second account"),origin,save,fixture:newsletterFixture});
    }else if(process.argv.includes("--wave63-topic-mutation")){
      stage="Wave63 Jazz topic mutations";
      await topicMutationProof({owner,other:await account("Wave63 Topic Account B"),origin,save});
    }else if(process.argv.includes("--wave62-topic-subscription")){
      stage="Wave62 Jazz topic subscription";
      await topicSubscriptionProof({owner,other:await account("Wave62 Topic Account B"),origin,browser,save});
    }else if(process.argv.includes("--wave61-restoration-model-settings")){
      stage="Wave61 empty-folder revision";
      await emptyFolderRevisionProof({owner,viewer:await account("Wave61 Revision Viewer"),board,origin,api,authorize,connect,success,save});
      stage="Wave61 model settings parity";
      await modelSettingsParityProof({owner,board,origin,save});
    }else if(process.argv.includes("--wave60-folder-adoption")){
      await wave60Folders();
    }else if(process.argv.includes("--wave58-combined")){
      stage="Wave58 attached document citation";
      await wave58GlobalDocumentProof({owner,viewer:await account("Wave58 Viewer"),board,origin,api,authorize,connect,success,save});
      stage="Wave58 two-child adoption";
      const adopter=await account("Wave58 Adoption Owner",true);
      await localBoardAdoptionProof({owner:adopter,viewer:await account("Wave58 Adoption Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(adopter),nestedFolder:true,twoChildren:true});
    }else if(process.argv.includes("--wave58-global-document")){
      stage="Wave58 attached document citation";
      await wave58GlobalDocumentProof({owner,viewer:await account("Wave58 Viewer"),board,origin,api,authorize,connect,success,save});
    }else if(process.argv.includes("--wave56-global-search")){
      stage="Wave56 global search, edit and Jazz reload";
      await wave56GlobalSearchProof({owner,editor:await account("Wave56 Editor"),viewer:await account("Wave56 Viewer"),board,origin,api,authorize,connect,success,save});
    }else if(process.argv.includes("--wave55-global-edit")){
      stage="Wave55 attached global edit and independent readback";
      await wave55GlobalEditProof({owner,editor:await account("Wave55 Editor"),viewer:await account("Wave55 Viewer"),board,origin,api,authorize,connect,success,save,readDenials:()=>backend.denials});
    }else if(process.argv.includes("--wave53-closeout")){
      const foreign=await account("Wave53 foreign account"),results=[];
      const run=async(name,fn)=>{
        stage="Wave 53 "+name;
        try{await fn();results.push({name,passed:true});}
        catch(error){results.push({name,passed:false,error:safeException(error)});console.error("WAVE53_JOURNEY_FAILURE",name,JSON.stringify(safeException(error)));}
      };
      await run("global-association-signin",()=>globalChatProof({owner,browser,board,origin,api,save,foreign}));
      await run("invitation-board-return",()=>wave52InvitationProof({browser,owner,outsider:foreign,origin,api,save,diagnostics}));
      await run("selection-context",()=>wave53SelectionProof({owner,board,origin,api,authorize,connect,success,save}));
      await run("public-visibility",async()=>wave53VisibilityProof({owner,editor:await account("Wave53 visibility editor"),viewer:await account("Wave53 visibility viewer"),outsider:foreign,origin,api,authorize,connect,success,save}));
      const summary={browser:helium?"Helium":"Chromium",results};
      await save("wave53-closeout-result",summary);
      assert.ok(results.every(r=>r.passed),JSON.stringify(results));
      console.log("WAVE53_CLOSEOUT_PASS");
    }else if(wave50Closeout){
      const results=[];
      const run=async(name,fn)=>{
        stage="Wave 50 "+name;
        try{await fn();results.push({name,passed:true});}
        catch(error){results.push({name,passed:false,error:safeException(error)});console.error("WAVE50_JOURNEY_FAILURE",name,JSON.stringify(safeException(error)));}
      };
      await run("global",async()=>globalChatProof({owner,browser,board,origin,api,save,foreign:await account("Foreign global account")}));
      await run("widget",async()=>wave50WidgetJourney({owner,viewer:await account("Historical Widget Viewer"),board,origin,api,authorize,connect,success}));
      await run("compact",async()=>compactAssistantProof({owner,board,origin,authorize,connect,success,save,evidence}));
      const summary={browser:helium?"Helium":"Chromium",results};
      await save("wave50-closeout-result",summary);
      await writeFile(join(evidence,"diagnostics","wave50-closeout-result.json"),JSON.stringify(summary,null,2));
      assert.ok(results.every(r=>r.passed),JSON.stringify(results));
    }else if(globalChat)await globalChatProof({owner,browser,board,origin,api,save,foreign:await account("Foreign global account")});
    else if(process.argv.includes("--wave50-widget"))await wave50WidgetJourney({owner,viewer:await account("Historical Widget Viewer"),board,origin,api,authorize,connect,success});
    else if(threadRetry)await threadRetryProof({owner,browser,board,origin,api,save,restartOwner:()=>restartOwnerProfile(owner)});
    else if(process.argv.includes("--native-trading-attachment"))await nativeTradingAttachmentProof({owner,board,origin,save,evidence,diagnostics});
    else if(process.argv.includes("--native-preview"))await nativePreviewProof({owner,board,origin,save,evidence,diagnostics});
    else if(process.argv.includes("--canvas-pagination"))await runPaginationFixture(owner,board);
    else if(process.argv.includes("--selection-draw"))await selectionDrawProof({owner,viewer:await account("Drawing Viewer"),board,origin,api,authorize,connect,success,save,evidence,diagnostics});
    else if(process.argv.includes("--selection-actions")||process.argv.includes("--selection-undo"))await selectionActionProof({owner,editor:await account("Selection Editor"),board,origin,api,authorize,connect,success,save,evidence,diagnostics,checkUndo:process.argv.includes("--selection-undo")});
    else if(process.argv.includes("--folder-lifecycle"))await folderLifecycleProof({owner,viewer:await account("Folder Lifecycle Viewer"),board,origin,api,authorize,connect,success,save,evidence});
    else if(process.argv.includes("--mini-app-lifecycle"))await miniAppLifecycleProof({owner,editor:await account("Lifecycle Editor"),viewer:await account("Lifecycle Viewer"),board,origin,api,authorize,connect,success,save,evidence,diagnostics});
    else if(process.argv.includes("--native-memory"))await nativeMemoryProof({owner,viewer:await account("Private Memory Viewer"),board,origin,api,authorize,connect,success,save,evidence});
    else if(process.argv.includes("--native-code"))await nativeCodeProof({owner,board,origin,api,save,evidence,diagnostics});
    else if(process.argv.includes("--compact-assistant"))await compactAssistantProof({owner,board,origin,authorize,connect,success,save,evidence});
    else if(process.argv.includes("--local-sheet-image"))await localSheetImageProof({owner,origin,save,evidence});
    else if(process.argv.includes("--two-child-adoption"))await localBoardAdoptionProof({owner,viewer:await account("Two Child Adoption Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner),nestedFolder:true,twoChildren:true});
    else if(process.argv.includes("--two-folder-adoption"))await localBoardAdoptionProof({owner,viewer:await account("Two Folder Adoption Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner),nestedFolder:true,moveFolder:true});
    else if(process.argv.includes("--nested-folder-adoption"))await localBoardAdoptionProof({owner,viewer:await account("Nested Adoption Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner),nestedFolder:true});
    else if(process.argv.includes("--local-board-adoption"))await localBoardAdoptionProof({owner,viewer:await account("Adoption Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
    else if(process.argv.includes("--mixed-two-note-adoption"))await mixedTwoNoteAdoptionProof({owner,viewer:await account("Mixed Two Note Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
    else if(process.argv.includes("--mixed-adoption-tail"))await mixedAdoptionProof({owner,viewer:await account("Mixed Tail Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner),recoverTail:true});
    else if(process.argv.includes("--mixed-adoption"))await mixedAdoptionProof({owner,viewer:await account("Mixed Adoption Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
    else if(process.argv.includes("--image-adoption"))await imageAdoptionProof({owner,viewer:await account("Image Adoption Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
    else if(process.argv.includes("--document-adoption"))await documentAdoptionProof({owner,viewer:await account("Document Viewer"),origin,api,authorize,connect,success,save,restartOwner:()=>restartOwnerProfile(owner)});
    else if(process.argv.includes("--board-deletion"))await boardDeletionProof({owner,editor:await account("Deletion Editor"),viewer:await account("Deletion Viewer"),board,origin,api,authorize,connect,success,save});
    else if(process.argv.includes("--wave52-closeout")){
      const viewer=await account("Wave52 revision and nonmember reader");
      stage="Wave52 linked revision";
      await noteRevisionProof({owner,viewer,board,origin,api,authorize,connect,success,save});
      stage="Wave52 fresh invitation, returning session and visibility matrix";
      await wave52InvitationProof({browser,owner,outsider:viewer,origin,api,save,diagnostics});
    }
    else if(process.argv.includes("--note-revision"))await noteRevisionProof({owner,viewer:await account("Revision Viewer"),board,origin,api,authorize,connect,success,save});
    else if(process.argv.includes("--profile-cutover"))await profileCutoverProof({owner,viewer:await account("Profile Viewer"),board,origin,api,authorize,connect,save});
    else if(process.argv.includes("--presentation-camera"))await presentationCameraProof({owner,board,origin,api,authorize,connect,success,save,evidence,diagnostics});
    else if(process.argv.includes("--canvas-generation"))await canvasGenerationProof({owner,board,origin,api,authorize,connect,success,evidence,diagnostics});
    else if(process.argv.includes("--canvas-layout-geometry"))await canvasLayoutGeometryProof({owner,viewer:await account("Layout Geometry Viewer"),board,origin,api,authorize,connect,success,save,evidence});
    else if(process.argv.includes("--canvas-containment"))await canvasContainmentProof({owner,board,origin,authorize,connect,success,save,evidence});
    else if(process.argv.includes("--canvas-overview-edges"))await canvasOverviewEdgesProof({owner,viewer:await account("Overview Reader"),board,origin,api,authorize,connect,success,save,evidence});
    else if(process.argv.includes("--canvas-caption-edit"))await canvasCaptionEditProof({owner,board,origin,authorize,connect,success,save,evidence});
    else if(process.argv.includes("--canvas-caption-arrival")){
      const {left}=await canvasCaptionArrivalProof({owner,board,origin,api,authorize,connect,success,save,evidence,diagnostics});
      await canvasViewerOrderProof({owner,viewer:await account("Canvas Ordering Viewer"),left,board,origin,api,authorize,connect,success,save,evidence,diagnostics});
    }
    else if(process.argv.includes("--viewport-vision")){
      await viewportVisionProof({owner,board,origin,authorize,connect,success,save});
      await boardTitleProof({owner,viewer:await account("Title Viewer"),board,origin,api,authorize,connect,success,save,evidence});
    }
    else if(process.argv.includes("--pdf-document"))await pdfDocumentProof({owner,viewer:await account("PDF Viewer"),board,origin,api,authorize,connect,success,save,evidence,diagnostics});
    else if(process.argv.includes("--asset-picker"))await assetPickerProof({owner,viewer:await account("Picker Viewer"),board,origin,api,authorize,connect,success,save,evidence,diagnostics});
    else if(process.argv.includes("--image-assets"))await imageAssetProof({owner,viewer:await account("Image Viewer"),board,origin,api,authorize,connect,success,save,evidence});
    else if(process.argv.includes("--board-title"))await boardTitleProof({owner,viewer:await account("Title Viewer"),board,origin,api,authorize,connect,success,save,evidence});
    else if(process.argv.includes("--assistant-context-compaction"))await assistantContextCompactionProof({owner,board,origin,authorize,connect,success,save});
    else if(process.argv.includes("--scoped-canvas-discovery"))await scopedCanvasDiscoveryProof({owner,viewer:await account("Discovery Viewer"),board,origin,api,authorize,connect,success,save});
    else if(process.argv.includes("--canvas-page-transport"))await canvasPageTransportProof({owner,viewer:await account("Transport Viewer"),board,origin,api,authorize,connect,success,save});
    else if(process.argv.includes("--nested-sheet")||process.argv.includes("--nested-sheet-reference-undo"))await nestedSheetProof({owner,viewer:await account("Sheet Viewer"),board,origin,api,authorize,connect,success,save,evidence,referenceUndo:process.argv.includes("--nested-sheet-reference-undo")});
    else if(process.argv.includes("--sheet-subtree-interfaces"))await sheetSubtreeInterfacesProof({owner,viewer:await account("Subtree Interface Viewer"),board,origin,api,authorize,connect,success,save,evidence});
    else if(process.argv.includes("--sheet-entity-deletion")||process.argv.includes("--sheet-visible-deletion"))await sheetEntityDeletionProof({owner,viewer:await account("Sheet Deletion Viewer"),board,origin,api,authorize,connect,success,save,evidence,nestedGap:process.argv.includes("--sheet-entity-deletion")});
    else if(process.argv.includes("--offline-size")){
      const editor=await account("Offline Size Editor",true);
      await offlineSizeProof({owner,editor,viewer:await account("Offline Size Viewer"),board,origin,api,authorize,connect,success,save,evidence,restartEditor:(offline)=>restartOwnerProfile(editor,offline)});
    }
    else if(process.argv.includes("--offline-position")){
      const editor=await account("Offline Position Editor",true);
      await offlinePositionProof({owner,editor,viewer:await account("Offline Position Viewer"),board,origin,api,authorize,connect,success,save,evidence,restartEditor:(offline)=>restartOwnerProfile(editor,offline)});
    }
    else if(process.argv.includes("--offline-markdown-edit")){
      const editor=await account("Offline Markdown Editor",true);
      await offlineMarkdownEditProof({owner,editor,viewer:await account("Offline Markdown Viewer"),board,origin,api,authorize,connect,success,save,evidence,restartEditor:(offline)=>restartOwnerProfile(editor,offline)});
    }
    else if(process.argv.includes("--offline-image-reader"))await offlineImageReaderProof({owner,other:await account("Offline Image Other"),board,origin,api,authorize,connect,success,save,evidence,restartOwner:(offline)=>restartOwnerProfile(owner,offline)});
    else if(process.argv.includes("--offline-board-reader"))await offlineBoardReaderProof({owner,other:await account("Offline Other"),board,origin,api,authorize,connect,success,save,evidence,restartOwner:(offline)=>restartOwnerProfile(owner,offline)});
    else if(process.argv.includes("--pwa-proof"))await pwaProof({browser,owner,board,origin,api,authorize,connect,success,save,evidence});
    else if(process.argv.includes("--runnable-format"))await runnableFormatProof({browser,owner,board,origin,api,authorize,connect,success,save,evidence});
    else if(process.argv.includes("--sprint-workspace"))await sprintWorkspaceProof({browser,owner,board,origin,api,save,evidence});
    else await runNarrowChrome(board,owner);
  }else if(restoreRehearsal){
    await runRestoreRehearsal(board,owner,other);
  }else if(presentation){
    await runPresentation(board,owner,other);
  }else if(persistentMcp){
    await runPersistentMcp(board,owner,other);
  }else if(filteredSharing){
    await runFilteredSharing(board,owner,other);
  }else{
  stage="persistent profile create";
  await stop(backend);await startBackend("1");
  await op.goto(origin+"/boards/"+board);
  await op.getByRole("button",{name:"Open board Data"}).click();
  const data=op.getByRole("region",{name:"Board Data"});
  await expect(data.getByText("No saved views on this board.",{exact:true})).toBeVisible(options);
  const tableResponse=op.waitForResponse(r=>r.url().endsWith("/records/tables/create")&&r.request().method()==="POST");
  await data.getByLabel("Table name",{exact:true}).fill("Persistent table");
  await data.getByRole("button",{name:"Create table",exact:true}).click();
  const table=await tableResponse;assert.equal(table.status(),201);
  const created=await table.json();assert.equal(created.replayed,false);
  const input=table.request().postDataJSON();
  await expect(grid(op)).toHaveAttribute("data-dataset-id",created.datasetId,options);
  await expect(grid(op)).toHaveAttribute("data-view-id",created.defaultViewId);
  await expect(grid(op).getByRole("columnheader",{name:"Title"})).toHaveAttribute("data-field-id",created.fieldId);
  await expect(op.getByRole("button",{name:"Save view",exact:true})).toHaveCount(0);
  stage="committed row response lost; reload and exact retry";
  // Intercept the actual browser POST, let it reach the authority, capture
  // its committed 201 and discard the reply before it reaches the UI.
  let resolveFirstRow, rejectFirstRow;
  const firstRow=new Promise((yes,no)=>{resolveFirstRow=yes;rejectFirstRow=no;});
  const dropRowReply=async route=>{
    try{
      const input=route.request().postDataJSON();
      const committed=await route.fetch();
      assert.equal(committed.status(),201);
      const result=await committed.json();
      assert.equal(result.replayed,false);
      await route.abort("failed");
      resolveFirstRow({input,result});
    }catch(error){rejectFirstRow(error);await route.abort("failed").catch(()=>{});}
  };
  await op.route("**/patchboard-private/api/records/rows/create",dropRowReply,{times:1});
  await data.getByLabel("New row Title",{exact:true}).fill("Still here after restart");
  await data.getByRole("button",{name:"Add row",exact:true}).click();
  const first=await firstRow;
  const row=first.result,rowInput=first.input;
  assert.equal(row.updatedBy,owner.identity.accountId);
  await expect(data.getByText(/Commit outcome unconfirmed/)).toBeVisible(options);
  await expect(data.getByRole("button",{name:"Retry Add row",exact:true})).toBeEnabled(options);
  await op.reload();
  await op.getByRole("button",{name:"Open board Data"}).click();
  await expect(data.getByText(/Commit outcome unconfirmed/)).toBeVisible(options);
  await expect(data.getByLabel("New row Title",{exact:true})).toHaveValue(rowInput.value);
  await expect(data.getByLabel("New row Title",{exact:true})).toBeDisabled();
  await expect(data.getByRole("button",{name:"Add row",exact:true})).toBeDisabled();
  // Committed row is already visible from authoritative readback, even
  // though the browser never received the successful write response.
  await expect(grid(op).locator("[data-record-id]")).toHaveAttribute("data-record-id",row.recordId,options);
  await expect(op.getByText("1 matching records",{exact:true})).toBeVisible(options);
  await op.screenshot({path:join(evidence,"reload-before-retry.png")});
  const rowResponse=op.waitForResponse(r=>r.url().endsWith("/records/rows/create")&&r.request().method()==="POST");
  await data.getByRole("button",{name:"Retry Add row",exact:true}).click();
  const rowReply=await rowResponse;assert.equal(rowReply.status(),201);
  assert.deepEqual(rowReply.request().postDataJSON(),rowInput);
  const replay=await rowReply.json();assert.deepEqual(replay,{...row,replayed:true});
  await expect(data.getByText("Row added.",{exact:true})).toBeVisible(options);
  await expect(data.getByRole("button",{name:"Retry Add row",exact:true})).toHaveCount(0);
  await expect.poll(()=>op.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith("dim0:catalog-intent:v1:")).length)).toBe(0);
  console.log("PERSISTENT_ROW_RELOAD_RETRY_PASS",JSON.stringify({requestId:rowInput.request_id,recordId:row.recordId,receiptId:row.receiptId,eventId:row.eventId,replayed:replay.replayed,identicalInput:true}));
  await expect(grid(op).getByRole("cell",{name:"Still here after restart",exact:true})).toBeVisible(options);
  await expect(grid(op).locator("[data-record-id]")).toHaveAttribute("data-record-id",row.recordId);
  await expect(op.getByText("1 matching records",{exact:true})).toBeVisible();
  await op.screenshot({path:join(evidence,"before-restart.png")});
  const ref={board_id:board,dataset_id:created.datasetId,view_id:created.defaultViewId};

  stage="nonmember and scope boundaries";
  const denied={
    table:(await api(np,"records/tables/create",{...input,request_id:randomUUID()})).status,
    row:(await api(np,"records/rows/create",{...rowInput,request_id:randomUUID()})).status,
    list:(await api(np,"records/views?board_id="+board)).status,
    query:(await api(np,"records/views/owner-query",{...ref,page_size:1})).status
  };
  assert.deepEqual(denied,{table:403,row:403,list:403,query:403});
  const unsupported={
    share:(await api(op,"records/views/share",ref)).status,
    createView:(await api(op,"records/views/create",{})).status,
    patch:(await api(op,"records/patch",{})).status,
    unrestricted:(await api(op,"records/dataset?board_id="+board+"&dataset_id="+created.datasetId)).status
  };
  assert.deepEqual(unsupported,{share:404,createView:404,patch:404,unrestricted:404});
  const meta=await (await fetch(origin+"/.well-known/oauth-authorization-server/patchboard-auth")).json();
  assert.ok(Array.isArray(meta.scopes_supported)&&!meta.scopes_supported.includes("table:create"));
  await op.keyboard.press("Escape");
  await op.getByRole("button",{name:"Share this board"}).click();
  await expect(op.getByRole("region",{name:"Saved view links"})).toHaveCount(0);
  await op.keyboard.press("Escape");

  stage="close authority and reopen persistent store";
  const before=await snapshot(board,op);assert.deepEqual(counts(before),one);
  assert.equal(before.typedRecords[0].updatedBy,owner.identity.accountId);
  assert.equal(before.typedRecords[0].id,row.recordId);
  assert.equal(before.typedRecords[0].cells[created.fieldId],"Still here after restart");
  assert.equal(before.typedCatalogReceipts[0].id,created.receiptId);
  assert.equal(before.typedCatalogEvents[0].id,created.eventId);
  assert.equal(before.typedPatchReceipts[0].id,row.receiptId);
  assert.equal(before.typedPatchEvents[0].id,row.eventId);
  // Reopen through the same HTTPS origin and existing passkey account, not a reseeded store.
  await op.goto(origin+"/boards");
  await op.getByRole("button",{name:"Sign out",exact:true}).click();
  await expect(op).toHaveURL(origin+"/signin",options);
  await op.getByRole("button",{name:"Sign in with passkey",exact:true}).click();
  await expect(op).toHaveURL(origin+"/boards",options);
  const identity=(await api(op,"me")).body;
  assert.equal(identity.id,owner.identity.id);assert.equal(identity.accountId,owner.identity.accountId);
  await op.getByRole("button",{name:/Persistent catalog rehearsal/}).click();
  await op.getByRole("button",{name:"Open board Data"}).click();
  await op.getByRole("button",{name:"Open saved view All rows",exact:true}).click();
  await expect(grid(op).getByRole("cell",{name:"Still here after restart",exact:true})).toBeVisible(options);
  await expect(grid(op)).toHaveAttribute("data-dataset-id",created.datasetId);
  await expect(grid(op)).toHaveAttribute("data-view-id",created.defaultViewId);
  await expect(grid(op).getByRole("columnheader",{name:"Title"})).toHaveAttribute("data-field-id",created.fieldId);
  await expect(grid(op).locator("[data-record-id]")).toHaveAttribute("data-record-id",row.recordId);
  await op.screenshot({path:join(evidence,"after-restart.png")});
  const after=await snapshot(board,op);assert.deepEqual(after,before);

  stage="turn persistent profile off without changing data";
  await stop(backend);await startBackend("0");await op.goto(origin+"/boards/"+board);
  await expect(op.getByRole("button",{name:"Share this board"})).toBeVisible(options);
  const off={list:(await api(op,"records/views?board_id="+board)).status,
    table:(await api(op,"records/tables/create",input)).status,
    row:(await api(op,"records/rows/create",rowInput)).status,
    query:(await api(op,"records/views/owner-query",{...ref,page_size:1})).status};
  assert.deepEqual(off,{list:404,table:404,row:404,query:404});
  await expect(op.getByRole("button",{name:"Open board Data"})).toHaveCount(0);
  assert.deepEqual(await snapshot(board,op),before);
  await save("persistent-text-catalog-trace",{profile:"persistent HTTPS (loopback TLS proxy)",qaFlags:false,
    nonTemporaryFixture:true,initial:zero,created,row,replay,rowRequestId:rowInput.request_id,identicalRowRetry:true,lostCommittedResponse:true,reloadedBeforeConfirmation:true,denied,unsupported,tableCreateScopeAdvertised:false,
    postRestart:counts(after),sameAccount:true,stableIds:true,writerPreserved:true,afterFeatureOff:counts(before),off});
  console.log("PERSISTENT_TEXT_CATALOG_PASS",JSON.stringify({datasetId:created.datasetId,fieldId:created.fieldId,viewId:created.defaultViewId,recordId:row.recordId,counts:counts(after),identicalRowRetry:true,replayed:replay.replayed,denied,unsupported,off}));
  }
}catch(error){
  if(audit)await save("wave110-authority-partial",audit.report()).catch(()=>{});
  await diagnostics.failure(stage,error).catch(()=>console.error("BROWSER_DIAGNOSTIC_CAPTURE_FAILED",stage));
  console.error("PERSISTENT_TEXT_CATALOG_FAILURE",stage,JSON.stringify(safeException(error)));
  process.exitCode=1;
}finally{
  for(const client of clientList)await client.close().catch(()=>{});
  for(const context of persistentContexts)await context.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  for(const job of jobs)await stop(job);
  await newsletterFixture?.close();
  await new Promise(resolve=>tls.close(resolve));
  await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
