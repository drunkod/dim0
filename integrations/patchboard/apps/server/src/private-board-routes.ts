import type {ExternalMcpActivityTracker} from "./external-mcp-activity.ts";
import {isNativeAccountWorkActive,runNativeAccountRequest} from "./account-adapters/account-native-work.ts";
import type {AccountWorkLease} from "./account-adapters/account-deletion-fence.ts";
import {bindNativePatchLease,bindNativeScheduleSupplementLease} from "./account-adapters/account-native-patch-recovery.ts";
import {parseScheduleSupplementCommand} from "./community-view/schedule-supplement-command.ts";
import {bindNativeTitleLease} from "./account-adapters/account-native-title-recovery.ts";
import {JazzNodeQuotaReached} from "./jazz-document-quota.ts";
import { deleteSheetSubtreeInput, deleteSheetSubtree } from "./canvas-sheet-subtree.ts";
import { createSheetChildInput, createSheetChild } from "./canvas-sheet-child.ts";
import {createAssistantThread,listAssistantThreads,readAssistantThread,mutateAssistantThread,AssistantThreadConflict,AssistantThreadInvalid} from "./assistant-chat-threads.ts";
import {listAssistantMemory,mutateAssistantMemory,memoryCommandSchema,AssistantMemoryConflict} from "./assistant-memory.ts";
import {assistantCodeRequest} from "./assistant-code-route.ts";
import {portableMacRoute,portableMacRequest} from "./portable-mac-interpreter.ts";
import {localAssistantCodeRequest,type LocalCodeServices} from "./assistant-local-code-route.ts";
import {assistantManagedModelRequest} from "./assistant-managed-model-route.ts";
import {adoptCapturedBoard, adoptionDocumentsSchema,adoptionImageSchema,adoptionImagesSchema,BoardAdoptionConflict} from "./board-adoption.ts";
import {reconcileBoardAdoptionTail,verifyAdoptedDocumentCapture} from "./board-adoption-reconcile.ts";
import {isDirectFolderImageCapture,folderNestedAdoptionTailIds,isFolderDocumentCapture,hasSheetSubpageCapture,sheetSubpageAdoptionTailIds,hasLinkedAdoptionCapture,linkedAdoptionWithFrozenImagesTailIds} from "@patchboard/jazz-schema/canvas-adoption-nested-tail";
import {deletePrivateBoard} from "./board-deletion.ts";
import type {PageLifetimeRetirementStore} from "./page-lifetime-retirement.ts";
import {BOARD_PAGE_FIRST_CREATE_PATH,BoardPageFirstCreateAdmissionEnded,type BoardPageFirstCreateEntry} from "./community-view/personal-page-board-first-create-entry.ts";
import {jazzBillingRequest} from "./jazz-billing.ts";
import {stripeTestSessionRequest} from "./stripe-test-sessions.ts";
import {deletionReauthRequest} from "./account-adapters/account-deletion-reauth.ts";
import {deletionFenced} from "./account-adapters/account-deletion-fence.ts";
import {createPrivateBoardWithEntitlement,JazzBoardQuotaReached} from "./jazz-board-quota.ts";
import {accountDeletionPreflightRequest} from "./account-adapters/account-deletion-preflight.ts";
import {createTopicSubscription,listTopicSubscriptions,mutateTopicSubscription,TopicSubscriptionConflict} from "./topic-subscriptions.ts";
import {newsletterRequest} from "./newsletter-routes.ts";
import {revokeGrantWithReceipt,GrantDrainPending} from "./account-adapters/grant-admission.ts";
import { readGenerationSnapshot } from "./canvas-generation.ts";
import {restoreLatestNoteRevision,CanvasRevisionNotFound} from "./canvas-note-revisions.ts";
import {createProductionProfilePreferences} from "./account-adapters/production-profile-preferences.ts";
import {importCanvasAsset,readCanvasAsset,readBoundedAssetBytes} from "./canvas-assets.ts";
import {documentParserCapabilities,parseConfiguredDocument,readBoundedPdf,DocumentParserError} from "./assistant-document-parser.ts";
import {localDocumentParserRequest} from "./assistant-local-document-parser-route.ts";
import { checkAccess, canvasPageQuery, queryCanvasEntityPage } from "./canvas-entity-service.ts";
import { webServiceCapabilities, searchConfiguredWeb, fetchConfiguredWeb, previewConfiguredWeb, WebServiceError } from "./assistant-web-services.ts";
import {localConfiguredSearchAvailable,localConfiguredFetchAvailable,localConfiguredPreviewAvailable,localConfiguredSearchFence} from "./assistant-local-search-policy.ts";
import { readBoardVisibility,setBoardVisibility,readNativeBoardContext,readNativeCanvasSnapshot } from "./board-visibility.ts";
import { projectPrivateChronicle } from "./community-view/chronicle-route.ts";
import { readBoardTitle, renameBoardTitle, BoardTitleConflict } from "./board-title.ts";
import {createCanvasArtifact,writeArtifactInput} from "./canvas-artifact.ts";
import {createCodeSandbox,createCodeSandboxInput} from "./canvas-code-sandbox.ts";
import {formatCanvasEntity,formatCanvasInput} from "./canvas-format.ts";
import {writeCanvasDocument,writeDocumentInput,searchCanvasDocuments,docSearchInput} from "./canvas-document.ts";
import { CanvasAppletInvalid } from "./canvas-applet-source.ts";
import {CanvasMiniAppInvalid} from "./canvas-mini-app-source.ts";
import {CanvasWidgetInvalid} from "./canvas-widget-source.ts";
import { learnCanvasDiagram, learnCanvasApplet, learnCanvasHtmlWidget } from "./canvas-authoring-guide.ts";
import { arrangeCanvasNotes, arrangeNotesInput } from "./canvas-layout.ts";
import { searchCanvasNotes, searchInput } from "./canvas-note-search.ts";
import { createTypedCanvasNote, writeNoteInput, createCanvasFolder, createFolderInput } from "./canvas-note-create.ts";
import { navigateCanvasFolder, navigateFolderInput } from "./canvas-folder-navigation.ts";
import { moveCanvasEntities, moveCanvasInput } from "./canvas-reparent.ts";
import { createCanvasLink, createLinkInput } from "./canvas-link-create.ts";
import { groupCanvasEntities, groupCanvasInput } from "./canvas-group.ts";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Effect } from "effect";
import { z } from "zod";
import { canvasPresence, presenceInput } from "./canvas-presence.ts";
import { createAnswerDiagram, answerDiagramTransportInput, resolveAnswerDiagram, CanvasDiagramCanceled } from "./canvas-answer-diagram.ts";
import type { Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { auth } from "./private-auth/auth.ts";
import { fetchTradingData, TradingProviderError, tradingRanges } from "./finance-trading.ts";
import { searchAssetImages, AssetSearchError } from "./asset-search.ts";
import { privateAuthDatabase } from "./private-auth/db.ts";
import { memberDisplayNames, tryRememberJazzMemberIdentity } from "./private-auth/member-directory.ts";
import { listPrivateBoards } from "./private-auth/grants.ts";
import { privateAccountProfileRequest } from "./account-adapters/profile-routes.ts";
import { changeNativeBoardMemberRole } from "./account-adapters/board-member-role.ts";
import { claimBearerInvitation } from "./account-adapters/bearer-invitation-claim.ts";
import { BoardRoleChangeError } from "@patchboard/account-domain/native-board-member";
import {
  canvasEntityIdPattern, canvasBoardRole, getCanvasEntity, createCanvasEntity,
  updateCanvasEntity, deleteCanvasEntity, linkedDeletionTarget, linkedDeletionTargets,
  CanvasPermissionDenied, CanvasConflict, CanvasInvalid, CanvasHierarchyConflict, type CanvasPayload,
} from "./canvas-entity-service.ts";
import { getSharedAppletState, saveSharedAppletState, getSharedMiniAppState, saveSharedMiniAppState } from "./applet-state-service.ts";
import { patchCanvasMarkdown, patchCommunityScheduleEvent, canvasFieldPatchSchema, CanvasPatchRequestConflict, CanvasPatchCommitUnknown } from "./canvas-versioned-patch.ts";
import {sheetPatchAncestrySchema} from "./canvas-sheet-patch-guard.ts";
import {
  patchTypedRecord,readTypedRecord,
  TypedRecordPermissionDenied,TypedRecordGuardDenied,
  TypedRecordFieldInvalid,TypedRecordSchemaConflict,
  TypedRecordVersionConflict,TypedRecordRequestConflict,
  TypedRecordCommitUnknown
} from "./typed-record-patch.ts";
import {qaHttpsCatalogBoardAllowed,qaHttpsCatalogProfile} from "./qa-https-catalog-profile.ts";
import {typedRecordQaEnabled} from "./typed-record-qa-gate.ts";
import {persistentTextCatalogEnabled,persistentFilteredSharingEnabled,persistentNativeRowEditingEnabled} from "./persistent-text-catalog.ts";
import {createTextTable,addTextRow,
  TypedCatalogInvalid,TypedCatalogConflict,
  TypedCatalogLimit,TypedCatalogCommitUnknown
} from "./typed-catalog.ts";
import {
  createSavedTypedView,changeSavedTypedView,issueTypedViewShare,
  revokeTypedViewShare,querySavedTypedView,
  listOwnerSavedTypedViews,listEditorSavedTypedViews,listOwnerTypedViewShares,
  TypedViewAccessDenied,TypedViewUnsupported,TypedViewCursorChanged,
  TypedViewNotFound,TypedViewVersionConflict
} from "./typed-shared-view.ts";
import {
  changePrivateNote, createMcpNote, DemoBoardMissing, PrivatePermissionDenied,
  readBoard, RequestIdConflict, requirePrivateBoardAccess,
} from "./board-service.ts";

const boardIdSchema = z.string().uuid();
const entityIdSchema = z.string().regex(canvasEntityIdPattern);
const textSchema = z.string().trim().min(1).max(2000);
const requestSchema = z.string().trim().min(1).max(128);
const inviteSchema = z.string().regex(/^[\w-]{43}$/);
const positionSchema = z.number().finite().min(0).max(10000);
const canvasPayloadSchema = z.record(z.string(), z.unknown())
  .transform((value): CanvasPayload => value as CanvasPayload);
const safeJson = async (request: Request, maxBytes = 16_384) => {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > maxBytes) throw new Error("Request too large");
  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > maxBytes) throw new Error("Request too large");
  return JSON.parse(raw) as unknown;
};
const noStore = { "cache-control": "no-store", "referrer-policy": "no-referrer" };
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: noStore });

/** Only trusted server-side Better Auth sessions may execute private commands. */
export async function privateBoardRequest(
  request: Request,
  db: Db,
  jazzAccountFor: (subject: string) => Promise<string>,
  activity?:ExternalMcpActivityTracker,
  localCodeServices?:LocalCodeServices,
  pageLifetimes?: PageLifetimeRetirementStore,
  pageFirstCreate?: BoardPageFirstCreateEntry,
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  if (!pathname.startsWith("/patchboard-private/api/")) return json({ error: "Not found" }, 404);
  const session = await auth.api.getSession({ headers: request.headers });
  if(session&&deletionFenced(privateAuthDatabase(),session.user.id))return pathname==="/patchboard-private/api/me"?json({signedIn:false}):json({error:"ACCOUNT_UNAVAILABLE"},401);
  if (pathname === "/patchboard-private/api/me" && request.method === "GET") {
    if (!session) return json({ signedIn: false });
    const response=await runNativeAccountRequest(privateAuthDatabase(),session.user.id,request,async()=>{
      const accountId = await jazzAccountFor(session.user.id);
      tryRememberJazzMemberIdentity(privateAuthDatabase, accountId, session.user.id);
      return json({ signedIn: true, id: session.user.id, accountId, name: session.user.name });
    },undefined,{trackRead:true});
    return response.status===401?json({signedIn:false}):response;
  }
  // Match Dim0's original share-link contract: a holder of the
  // fragment-borne secret may preview the invite BEFORE registering.
  // The digest is checked without consuming the link or creating a grant.
  // Keep private board and account endpoints session-protected.
  if (pathname === "/patchboard-private/api/invites/preview" && request.method === "POST") {
    try {
      const parsed = z.object({
        board_id: boardIdSchema, token: inviteSchema,
      }).strict().parse(await safeJson(request));
      const digest = createHash("sha256").update(parsed.token).digest("hex");
      const invite = await db.one(app.boardInvites.where({
        boardId: parsed.board_id, token: digest,
      }));
      if (!invite || (invite.expiresAtEpochMs !== null &&
          invite.expiresAtEpochMs < Date.now())) {
        return json({ error: "Invitation expired or revoked" }, 404);
      }
      return json({ role: invite.role });
    } catch (error) {
      if (error instanceof z.ZodError || error instanceof SyntaxError) {
        return json({ error: "Invalid invitation request" }, 400);
      }
      throw error;
    }
  }
  if (!session) return json({ error: "Sign in required" }, 401);
  return runNativeAccountRequest(privateAuthDatabase(),session.user.id,request,lease=>authorizedPrivateBoardRequest(request,db,jazzAccountFor,session,url,pathname,lease,activity,localCodeServices,pageLifetimes,pageFirstCreate),undefined,{trackRead:true});
}

async function authorizedPrivateBoardRequest(request:Request,db:Db,jazzAccountFor:(subject:string)=>Promise<string>,session:NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>,url:URL,pathname:string,lease:AccountWorkLease|null,activity?:ExternalMcpActivityTracker,localCodeServices?:LocalCodeServices,pageLifetimes?:PageLifetimeRetirementStore,pageFirstCreate?:BoardPageFirstCreateEntry):Promise<Response>{
  if(pathname==="/patchboard-private/api/assistant-local-document-parser"){
    const subjectId=session.user.id,accountId=await jazzAccountFor(subjectId);
    return localDocumentParserRequest(request,{subjectId,accountId},async()=>{
      try{
        const latest=await auth.api.getSession({headers:request.headers});
        return latest?.user.id===subjectId&&!deletionFenced(privateAuthDatabase(),subjectId)&&
          await jazzAccountFor(subjectId)===accountId;
      }catch{return false;}
    });
  }
  // Global web clients fence the initiating account in addition to the session.
  // Existing board clients that do not send this optional header are unchanged.
  if(pathname.startsWith("/patchboard-private/api/assistant-web/")){
    const expected=request.headers.get("x-expected-account-id");
    if(expected!==null&&expected!==await jazzAccountFor(session.user.id))return json({error:"ACCOUNT_CHANGED"},403);
  }
  const localSearch=request.headers.has("x-device-local-search");
  if(localSearch&&pathname.startsWith("/patchboard-private/api/assistant-web/")){
    const capability=pathname==="/patchboard-private/api/assistant-web/capabilities"&&request.method==="GET";
    const search=pathname==="/patchboard-private/api/assistant-web/search"&&request.method==="POST";
    const extract=pathname==="/patchboard-private/api/assistant-web/fetch"&&request.method==="POST";
    const preview=pathname==="/patchboard-private/api/assistant-web/preview"&&request.method==="POST";
    const execution=search||extract||preview;
    if(!capability&&!execution)return json({error:"LOCAL_SEARCH_UNSUPPORTED"},400);
    const rejected=localConfiguredSearchFence(request,{subjectId:session.user.id,accountId:await jazzAccountFor(session.user.id)},execution);
    if(rejected)return json({error:rejected===403?"ACCOUNT_CHANGED":"INVALID_LOCAL_SEARCH_REQUEST"},rejected);
    if(capability){
      const available=localConfiguredSearchAvailable();
      const fetchAvailable=localConfiguredFetchAvailable();
      const previewAvailable=localConfiguredPreviewAvailable();
      return json({search:available?["tavily"]:[],fetch:fetchAvailable,preview:previewAvailable,localSearch:available,...(fetchAvailable?{localFetch:true}:{}),...(previewAvailable?{localPreview:true}:{})});
    }
    if(search&&!localConfiguredSearchAvailable())return json({error:"LOCAL_SEARCH_UNAVAILABLE"},503);
    if(extract&&!localConfiguredFetchAvailable())return json({error:"LOCAL_FETCH_UNAVAILABLE"},503);
    if(preview&&!localConfiguredPreviewAvailable())return json({error:"LOCAL_PREVIEW_UNAVAILABLE"},503);
  }
  if (pathname === "/patchboard-private/api/assistant-web/capabilities" && request.method === "GET")
    return json(webServiceCapabilities());
  if (pathname === "/patchboard-private/api/assistant-web/search" || pathname === "/patchboard-private/api/assistant-web/fetch" || pathname === "/patchboard-private/api/assistant-web/preview") {
    if(request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
    if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
    try {
      const body=await safeJson(request,8192);
      if(pathname.endsWith("/search")){
        const parsed=z.object({query:z.string().trim().min(1).max(2000),engine:z.enum(["linkup","tavily","perplexity","exa"])}).strict().parse(body);
        if(localSearch&&parsed.engine!=="tavily")return json({error:"LOCAL_SEARCH_UNSUPPORTED"},400);
        return json(await searchConfiguredWeb(parsed.query,parsed.engine));
      }
      const parsed=z.object({url:z.string().max(2048)}).strict().parse(body);
      if(pathname.endsWith("/preview")){
        if(!localSearch)return json(await previewConfiguredWeb(parsed.url));
        const subjectId=session.user.id,accountId=request.headers.get("x-expected-account-id");
        const current=async()=>{
          try{
            const latest=await auth.api.getSession({headers:request.headers});
            return !request.signal.aborted&&latest?.user.id===subjectId&&!deletionFenced(privateAuthDatabase(),subjectId)&&
              await jazzAccountFor(subjectId)===accountId;
          }catch{return false;}
        };
        if(url.search||!await current())return json({error:url.search?"INVALID_LOCAL_SEARCH_REQUEST":"ACCOUNT_CHANGED"},url.search?400:403);
        if(!localConfiguredPreviewAvailable())return json({error:"LOCAL_PREVIEW_UNAVAILABLE"},503);
        const result=await previewConfiguredWeb(parsed.url);
        if(!await current())return json({error:"ACCOUNT_CHANGED"},403);
        return json(result);
      }
      return json(await fetchConfiguredWeb(parsed.url));
    } catch(error) {
      if(error instanceof WebServiceError)return json({error:error.message},error.status);
      if(error instanceof z.ZodError || error instanceof SyntaxError)return json({error:"Invalid web service request"},400);
      return json({error:"Web service unavailable"},502);
    }
  }
  // Stateless configured search: authenticated subject, no Jazz record lookup.
  if (pathname === "/patchboard-private/api/utils/images/search" && request.method === "GET") {
    try {
      const parsed = z.object({
        query: z.string().trim().min(1).max(200),
        engine: z.enum(["unsplash", "serper", "linkup"]).default("unsplash"),
        limit: z.coerce.number().int().min(1).max(20).default(5),
      }).parse({
        query: url.searchParams.get("query") ?? undefined,
        engine: url.searchParams.get("engine") ?? undefined,
        limit: url.searchParams.get("limit") ?? undefined,
      });
      return json({ images: await searchAssetImages(parsed.query, parsed.engine, parsed.limit) });
    } catch (error) {
      if (error instanceof AssetSearchError) return json({ error: error.message }, error.status);
      if (error instanceof z.ZodError) return json({error:"Invalid input"},400);
      return json({error:"Image search provider unavailable"},502);
    }
  }
  // Stateless finance: verified subject only, no legacy JWT or Jazz lookup.
  if (pathname === "/patchboard-private/api/finance/trading" && request.method === "GET") {
    try {
      const parsed = z.object({
        symbol: z.string().trim().min(1).max(24),
        range: z.enum(tradingRanges).default("1d"),
      }).parse({
        symbol: url.searchParams.get("symbol") ?? undefined,
        range: url.searchParams.get("range") ?? undefined,
      });
      return json({ trading_data: await fetchTradingData(parsed.symbol, parsed.range) });
    } catch (error) {
      if (error instanceof TradingProviderError) return json({error:error.message},error.status);
      if (error instanceof z.ZodError) return json({error:"Invalid trading request"},400);
      return json({error:"Trading data unavailable"},502);
    }
  }
  if(pathname==="/patchboard-private/api/account/deletion/reauth"){
    const accountId=await jazzAccountFor(session.user.id);
    tryRememberJazzMemberIdentity(privateAuthDatabase,accountId,session.user.id);
    return await deletionReauthRequest(request,privateAuthDatabase(),session.user.id,accountId,session.session.id);
  }
  if(pathname==="/patchboard-private/api/account/deletion/preflight"){
    return await accountDeletionPreflightRequest(request,db,await jazzAccountFor(session.user.id));
  }
  // Account business preferences use canonical Jazz. Identity/grant routes
  // retain Better Auth SQL and do not require Jazz availability for revocation.
  if(pathname.startsWith("/patchboard-private/api/account/")){
    const expectedSubject=request.headers.get("x-expected-subject-id");
    if(expectedSubject!==null&&expectedSubject!==session.user.id)return json({error:"ACCOUNT_CHANGED"},403);
    const sql=privateAuthDatabase();
    const preferences=createProductionProfilePreferences(db,sql,session.user.id,jazzAccountFor);
    try{
      const expectedAccount=request.headers.get("x-expected-account-id");
      if(expectedAccount!==null&&expectedAccount!==await jazzAccountFor(session.user.id))return json({error:"ACCOUNT_CHANGED"},403);
      const response=await privateAccountProfileRequest(
        request,{id:session.user.id,name:session.user.name},sql,async(name,headers)=>{
          const updated=await auth.api.updateUser({headers,body:{name}});
          return updated.status===true;
        },preferences);
      if(response)return response;
    }catch{
      return json({error:"ACCOUNT_PROFILE_UNAVAILABLE"},503);
    }
  }
  const accountId = await jazzAccountFor(session.user.id);
  const expectedAccount=request.headers.get("x-expected-account-id");
  if(expectedAccount!==null&&expectedAccount!==accountId)return json({error:"ACCOUNT_CHANGED"},403);

  try {
    if (pageFirstCreate && pathname === BOARD_PAGE_FIRST_CREATE_PATH) {
      // Stock launch supplies no capability. An enabled operator composition
      // must use the existing authenticated native account-work lease.
      const subjectId = session.user.id;
      if (!lease || lease.subjectId !== subjectId || !isNativeAccountWorkActive(lease.id))
        return json({error:"PAGE_UNAVAILABLE"},404);
      const beforeWriteSubmit = () => {
        if (!isNativeAccountWorkActive(lease.id) || deletionFenced(privateAuthDatabase(),subjectId))
          throw new BoardPageFirstCreateAdmissionEnded();
      };
      return await pageFirstCreate(request,{accountId,beforeWriteSubmit});
    }
    if(activity&&pathname==="/patchboard-private/api/agent-activity"){
      if(request.method!=="GET")return json({error:"METHOD_NOT_ALLOWED"},405);
      const origin=request.headers.get("origin");
      if(origin!==null&&origin!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
      if(expectedAccount!==accountId||request.headers.get("x-expected-subject-id")!==session.user.id)
        return json({error:"ACCOUNT_CHANGED"},403);
      if(url.searchParams.getAll("board_id").length!==1||[...url.searchParams.keys()].some(key=>key!=="board_id"))
        return json({error:"Invalid input"},400);
      const id=boardIdSchema.parse(url.searchParams.get("board_id"));
      await canvasBoardRole(db,id,accountId);
      try{return json(activity.snapshot(id))}
      catch{return json({error:"ACTIVITY_UNAVAILABLE"},503)}
    }
    if(pathname==="/patchboard-private/api/billing/summary")return await jazzBillingRequest(request,db,accountId);
    if(pathname==="/patchboard-private/api/billing/checkout-session"||pathname==="/patchboard-private/api/billing/portal-session")return await stripeTestSessionRequest(request,db,accountId);
    if(pathname==="/patchboard-private/api/canvas"||pathname.startsWith("/patchboard-private/api/canvas/")){
      const expected=request.headers.get("x-expected-account-id");
      if(expected!==null&&expected!==accountId)return json({error:"ACCOUNT_CHANGED"},403);
    }
    if(pathname==="/patchboard-private/api/canvas/community-chronicle"){
      if(request.method!=="GET")return Response.json({error:"METHOD_NOT_ALLOWED"},{status:405,headers:{...noStore,allow:"GET"}});
      const params=url.searchParams;
      const board=params.getAll("board_id");
      const layer=params.getAll("layer_id");
      const [boardId]=board, [layerId]=layer;
      if([...params.keys()].some(key=>key!=="board_id"&&key!=="layer_id") || board.length!==1 || layer.length>1 ||
         !boardId || !boardIdSchema.safeParse(boardId).success || (layerId!==undefined&&!canvasEntityIdPattern.test(layerId)))
        return json({error:"INVALID_CHRONICLE_QUERY"},400);
      const result=projectPrivateChronicle(await readNativeCanvasSnapshot(db,boardId,accountId),{
        accountId,boardId,layerId:layerId??null,
      });
      return json(result.body,result.status);
    }
    if(pathname==="/patchboard-private/api/subscriptions/newsfeeds"||pathname.startsWith("/patchboard-private/api/subscriptions/newsfeeds/"))
      return await newsletterRequest(request,db,accountId);
    if(pathname==="/patchboard-private/api/subscriptions/mutate"){
      if(request.headers.get("x-expected-account-id")!==accountId)return json({error:"ACCOUNT_CHANGED"},403);
      if(request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
      if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
      return json(await mutateTopicSubscription(db,accountId,await safeJson(request,1024*1024)));
    }
    if(pathname==="/patchboard-private/api/subscriptions"){
      if(request.headers.get("x-expected-account-id")!==accountId)return json({error:"ACCOUNT_CHANGED"},403);
      if(request.method==="GET")return json(await listTopicSubscriptions(db,accountId));
      if(request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
      if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
      const result=await createTopicSubscription(db,accountId,await safeJson(request,32768));
      return json(result,result.replayed?200:201);
    }
    // No production inference port is bound until Jazz entitlement and metering are approved.
    if(pathname==="/patchboard-private/api/assistant-model/capabilities"||pathname==="/patchboard-private/api/assistant-model/complete")
      return await assistantManagedModelRequest(request,{subjectId:session.user.id,accountId},undefined,lease);
    if(portableMacRoute(request))return await portableMacRequest(request,db,accountId);
    if(pathname==="/patchboard-private/api/assistant-code/capabilities"||pathname==="/patchboard-private/api/assistant-code/run"){
      if(url.searchParams.get("scope")==="device-local"){
        const subjectId=session.user.id;
        return await localAssistantCodeRequest(request,{subjectId,accountId},async()=>{
          try{
            const latest=await auth.api.getSession({headers:request.headers});
            return latest?.user.id===subjectId&&!deletionFenced(privateAuthDatabase(),subjectId)&&
              await jazzAccountFor(subjectId)===accountId;
          }catch{return false;}
        },localCodeServices);
      }
      return await assistantCodeRequest(request,db,accountId);
    }
    if(pathname==="/patchboard-private/api/assistant/memory"){
      const boardId=boardIdSchema.parse(url.searchParams.get("board_id"));
      // The session, not the expected ID, is authority. The additional fence
      // prevents an async request from applying to a newly selected account.
      if(boardIdSchema.parse(url.searchParams.get("expected_account_id"))!==accountId)return json({error:"ACCOUNT_CHANGED"},403);
      if(request.method==="GET")return json(await listAssistantMemory(db,accountId,boardId));
      if(request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
      if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
      const command=memoryCommandSchema.parse(await safeJson(request,65536));
      return json(await mutateAssistantMemory(db,accountId,boardId,command));
    }
    if(pathname.startsWith("/patchboard-private/api/assistant/threads")){
      const threadRoot="/patchboard-private/api/assistant/threads";
      // Bind journal replay to the original authenticated account, including
      // account switches between the client's identity check and the POST.
      const expectedAccount=request.headers.get("x-expected-account-id");
      if(expectedAccount!==null&&expectedAccount!==accountId)return json({error:"ACCOUNT_CHANGED"},403);
      const scopeSchema=z.union([boardIdSchema,z.literal("global")]);
      const requestId=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
      if(request.method==="POST"&&request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
      if(pathname===threadRoot&&request.method==="GET"){
        const scope=scopeSchema.parse(url.searchParams.get("scope_key"));
        const offset=z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).parse(url.searchParams.get("offset")??"0");
        const limit=z.coerce.number().int().min(1).max(100).parse(url.searchParams.get("limit")??"100");
        return json(await listAssistantThreads(db,accountId,scope,offset,limit));
      }
      if(pathname===threadRoot&&request.method==="POST"){
        const parsed=z.object({threadId:boardIdSchema,scopeKey:scopeSchema,label:z.string().max(120),requestId,attachedBoardId:boardIdSchema.optional()}).strict().parse(await safeJson(request));
        return json(await createAssistantThread(db,accountId,parsed));
      }
      if(pathname===threadRoot+"/read"&&request.method==="GET")
        return json(await readAssistantThread(db,accountId,boardIdSchema.parse(url.searchParams.get("thread_id"))));
      if(pathname===threadRoot+"/mutate"&&request.method==="POST"){
        const change=z.discriminatedUnion("kind",[
          z.object({kind:z.literal("merge"),messages:z.array(z.unknown()).min(1).max(32)}).strict(),
          z.object({kind:z.literal("rename"),label:z.string().max(120)}).strict(),
          z.object({kind:z.literal("delete")}).strict(),
          z.object({kind:z.literal("attach"),boardId:boardIdSchema.nullable()}).strict()
        ]);
        const parsed=z.object({threadId:boardIdSchema,expectedVersion:z.number().int().min(1).max(Number.MAX_SAFE_INTEGER-1),requestId,change}).strict().parse(await safeJson(request,2_200_000));
        return json(await mutateAssistantThread(db,accountId,parsed));
      }
      return json({error:"METHOD_NOT_ALLOWED"},405);
    }
    if(pathname==="/patchboard-private/api/assets"){
      // The generic expected-account fence above precedes body parsing and
      // import. Also bind a supplied initiating subject before any upload.
      if(request.method==="POST"){
        const expectedSubject=request.headers.get("x-expected-subject-id");
        if(expectedSubject!==null&&expectedSubject!==session.user.id)return json({error:"ACCOUNT_CHANGED"},403);
      }
      const boardId=boardIdSchema.parse(url.searchParams.get("board_id"));
      if(request.method==="POST"){
        if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
        await checkAccess(db,boardId,accountId,true);
        const asset=await importCanvasAsset(db,boardId,accountId,await readBoundedAssetBytes(request),request.headers.get("content-type")??"");
        return json({board_id:boardId,asset_id:asset.assetId,sha256:asset.sha256,mime:asset.mime,byte_length:asset.byteLength,
          url:"/patchboard-private/api/assets?board_id="+encodeURIComponent(boardId)+"&asset_id="+encodeURIComponent(asset.assetId)});
      }
      if(request.method==="GET"){
        const asset=await readCanvasAsset(db,boardId,accountId,boardIdSchema.parse(url.searchParams.get("asset_id")));
        return new Response(Buffer.from(asset.bytes),{headers:{...noStore,"content-type":asset.mime,"x-content-type-options":"nosniff","content-length":String(asset.byteLength)}});
      }
      return json({error:"Method not allowed"},405);
    }
    if(pathname==="/patchboard-private/api/document-parser"){
      const boardId=boardIdSchema.parse(url.searchParams.get("board_id"));
      if(request.method==="GET"){
        await checkAccess(db,boardId,accountId,false);
        return json(documentParserCapabilities());
      }
      if(request.method!=="POST")return json({error:"Method not allowed"},405);
      if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
      await checkAccess(db,boardId,accountId,true);
      if(request.headers.get("content-type")!=="application/pdf")return json({error:"Upload must be a PDF"},400);
      try {
        const bytes=await readBoundedPdf(request);
        await checkAccess(db,boardId,accountId,true);
        const providerKey=request.headers.get("x-provider-key");
        const parsed=await parseConfiguredDocument(bytes,providerKey?{providerKey}:{});
        await checkAccess(db,boardId,accountId,true);
        return json(parsed);
      }catch(error){
        if(error instanceof DocumentParserError)return json({error:error.message},error.status);
        throw error;
      }
    }
    const visibilityPath=pathname.match(/^\/patchboard-private\/api\/boards\/([^/]+)\/visibility$/);
    if(visibilityPath){
      const boardId=boardIdSchema.parse(visibilityPath[1]);
      if(request.method==="GET")return json(await readBoardVisibility(db,boardId,accountId));
      if(request.method!=="PATCH")return json({error:"METHOD_NOT_ALLOWED"},405);
      if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
      const input=z.object({visibility:z.enum(["private","public"]),expected_version:z.number().int().positive().max(Number.MAX_SAFE_INTEGER-1)}).strict().parse(await safeJson(request,4096));
      return json(await setBoardVisibility(db,boardId,accountId,input.visibility,input.expected_version));
    }
    if(pathname==="/patchboard-private/api/board-title"){
      try{
        const boardId=boardIdSchema.parse(url.searchParams.get("board_id"));
        if(request.method==="GET")return json(await readBoardTitle(db,boardId,accountId));
        if(request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
        if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
        const parsed=z.object({board_id:boardIdSchema,title:z.string().trim().min(1).max(80),
          expected_version:z.number().int().positive(),request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
          origin:z.enum(["user","auto"])}).strict().parse(await safeJson(request));
        if(parsed.board_id!==boardId)return json({error:"Invalid board title request"},400);
        const input={boardId,title:parsed.title,expectedVersion:parsed.expected_version,requestId:parsed.request_id,origin:parsed.origin};
        if(lease)bindNativeTitleLease(privateAuthDatabase(),lease,accountId,input);
        return json(await renameBoardTitle(db,accountId,input));
      }catch(error){
        if(error instanceof BoardTitleConflict)return json({error:error.code},409);
        throw error;
      }
    }
    // A frozen local snapshot, not an arbitrary account ID, is the adoption command.
    // The local writer fence controls catalogue cutover; Jazz receipts control retries.
    if(pathname==="/patchboard-private/api/boards/adopt"||pathname==="/patchboard-private/api/boards/adopt/reconcile"||pathname==="/patchboard-private/api/boards/adopt/verify-documents"||pathname==="/patchboard-private/api/boards/adopt/verify-capture"){
      if(request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
      if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
      const entity=z.object({kind:z.enum(["node","link"]),payload:canvasPayloadSchema}).strict();
      const seq=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
      const requestId=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
      const initial=z.object({boardId:boardIdSchema,actorId:boardIdSchema,title:z.string().trim().min(1).max(80),
        requestId,capturedSeq:seq,entities:z.array(entity).max(500),documents:adoptionDocumentsSchema.optional(),image:adoptionImageSchema.optional(),images:adoptionImagesSchema.optional(),transcript:z.unknown().optional()}).strict();
      try{
        if(pathname.endsWith("/reconcile")){
          const command=z.object({initial,previousCapturedSeq:seq,previous:z.array(entity.extend({version:z.number().int().positive()})).max(500),
            capturedSeq:seq,requestId,entities:z.array(entity).max(500)}).strict().parse(await safeJson(request,7*1024*1024));
          if(command.initial.actorId!==accountId)return json({error:"ACCOUNT_SCOPE_CHANGED"},403);
          return json(await reconcileBoardAdoptionTail(db,{...command,initial:{...command.initial,actorId:accountId}}));
        }
        const command=initial.parse(await safeJson(request,2300000));
        if(command.actorId!==accountId)return json({error:"ACCOUNT_SCOPE_CHANGED"},403);
        if(pathname.endsWith("/verify-documents")||pathname.endsWith("/verify-capture")){
          const seqHeader=request.headers.get("x-adoption-captured-seq"),hashHeader=request.headers.get("x-adoption-snapshot-hash");
          const tail=seqHeader!==null||hashHeader!==null?z.object({
            capturedSeq:z.string().regex(/^(0|[1-9][0-9]{0,15})$/).transform(Number).pipe(seq),
            snapshotHash:z.string().regex(/^[a-f0-9]{64}$/),
          }).strict().parse({capturedSeq:seqHeader,snapshotHash:hashHeader}):undefined;
          return json(await verifyAdoptedDocumentCapture(db,{...command,actorId:accountId},tail));
        }
        // Keep root-only admission separate from bounded nested snapshots.
        // A direct folder image is not a general unlinked-graph exception.
        const directFolderImage=command.images!==undefined&&command.image===undefined&&command.documents===undefined&&
          isDirectFolderImageCapture(command.entities,command.boardId,command.images);
        let rootCapture=true;
        for(const entry of command.entities){
          const p=entry.payload,style=p.style;
          const capturedImage=entry.kind==="node"&&p.type==="note"&&(command.images??(command.image?[command.image]:[])).some(image=>p.id===image.entityId)&&style&&typeof style==="object"&&!Array.isArray(style)&&style.type==="image";
          if(entry.kind!=="node"||(p.type!=="note"&&!(p.type==="document"&&command.documents?.some(doc=>doc.id===p.id)))||p.parentId!=null||Object.hasOwn(p,"sheetParentId")||
            !style||typeof style!=="object"||Array.isArray(style)||
            (!capturedImage&&!["rectangle","ellipse","diamond","text","sticky","note","sheet"].includes(String(style.type)))||
            (Array.isArray(style.groupIds)&&style.groupIds.length)||
            (!capturedImage&&/(?:file:\/\/|blob:|asset:|data:image\/|\/patchboard-private\/api\/assets)/i.test(JSON.stringify(p))))
            {rootCapture=false;break;}
        }
        if(hasLinkedAdoptionCapture(command.entities)){
          if(command.documents!==undefined)return json({error:"ADOPTION_CONTENT_NOT_SUPPORTED"},400);
          try{linkedAdoptionWithFrozenImagesTailIds(command.entities,command.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}})),command.entities,command.boardId,command.images??(command.image?[command.image]:[]));}
          catch{return json({error:"ADOPTION_CONTENT_NOT_SUPPORTED"},400);}
        }else if(hasSheetSubpageCapture(command.entities)){
          if(command.documents!==undefined||command.image!==undefined||command.images!==undefined)return json({error:"ADOPTION_CONTENT_NOT_SUPPORTED"},400);
          try{sheetSubpageAdoptionTailIds(command.entities,command.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}})),command.entities,command.boardId);}
          catch{return json({error:"ADOPTION_CONTENT_NOT_SUPPORTED"},400);}
        }else if(!rootCapture&&!directFolderImage&&!isFolderDocumentCapture(command.entities,command.documents??[])){
          if(command.documents!==undefined||command.image!==undefined||command.images!==undefined)
            return json({error:"ADOPTION_CONTENT_NOT_SUPPORTED"},400);
          try{folderNestedAdoptionTailIds(command.entities,command.entities.map(row=>({...row,version:1,payload:{...row.payload,version:1}})),command.entities,true);}
          catch{return json({error:"ADOPTION_CONTENT_NOT_SUPPORTED"},400);}
        }
        return json(await adoptCapturedBoard(db,{...command,actorId:accountId}));
      }catch(error){
        if(error instanceof BoardAdoptionConflict)return json({error:"ADOPTION_REQUEST_CONFLICT"},409);
        if(error instanceof Error&&error.message==="Request too large")return json({error:"ADOPTION_SNAPSHOT_TOO_LARGE"},413);
        throw error;
      }
    }
    if(pathname==="/patchboard-private/api/boards/delete"){
      if(request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
      if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
      const input=z.object({board_id:boardIdSchema,request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)}).strict().parse(await safeJson(request));
      const result=await deletePrivateBoard(db,{boardId:input.board_id,actorId:accountId,requestId:input.request_id},0,pageLifetimes);
      // Jazz deletion is the access cutoff. Revoke the separate SQL credentials
      // after commit, on EVERY exact replay as well, so lost responses and
      // transient draining cannot leave a successfully reported stale grant.
      const sql=privateAuthDatabase();
      sql.prepare("UPDATE patchboard_typed_view_share SET version=version+1,revoked_at_ms=? WHERE board_id=? AND revoked_at_ms IS NULL").run(Date.now(),input.board_id);
      const grants=sql.prepare("SELECT id FROM patchboard_oauth_grant WHERE board_id=? AND revoked_at_ms IS NULL").all(input.board_id) as {id:string}[];
      try{for(const grant of grants)revokeGrantWithReceipt(sql,grant.id);}
      catch(error){if(error instanceof GrantDrainPending)return json({error:"BOARD_DELETED_GRANT_DRAIN_PENDING",retry_same_request_only:true},503);throw error;}
      return json(result);
    }
    if (pathname === "/patchboard-private/api/boards" && request.method === "GET") {
      return json({ boards: await listPrivateBoards(db, accountId) });
    }
    if (pathname === "/patchboard-private/api/boards" && request.method === "POST") {
      const parsed = z.object({ title: z.string().trim().min(1).max(80), title_origin:z.enum(["default","user"]).optional() }).strict().parse(await safeJson(request));
      const titleOrigin=parsed.title_origin==="default"&&parsed.title==="Untitled board"?"default":"user";
      return json(await createPrivateBoardWithEntitlement(db,accountId,parsed.title,titleOrigin),201);
    }
    if (pathname === "/patchboard-private/api/invite" && request.method === "POST") {
      const parsed = z.object({
        board_id: boardIdSchema,
        role: z.enum(["editor", "viewer"]),
        reusable: z.boolean().optional().default(false),
      }).strict().parse(await safeJson(request));
      const board = await db.one(app.boards.where({ id: parsed.board_id }));
      if (!board || board.ownerId !== accountId) return json({ error: "Only owner may invite" }, 403);
      const token = randomBytes(32).toString("base64url");
      const hash = createHash("sha256").update(token).digest("hex");
      // Original Dim0 reusable links stay active until the owner revokes
      // them; only single-use links have the 7-day expiration policy.
      const expiry = parsed.reusable ? null : Date.now() + 7 * 86_400_000;
      const pending = db.insert(app.boardInvites, {
        boardId: parsed.board_id,
        token: hash, // digest only; plaintext is never placed in Jazz
        role: parsed.role,
        singleUse: !parsed.reusable,
        expiresAtEpochMs: expiry,
      });
      await pending.wait({ tier: "global", timeoutMs: 10000 });
      // The original single-use Patchboard invite URL remains backwards-compatible.
      // Reusable group invites land directly on Dim0 Canvas after the passkey join.
      const inviteUrl = new URL(parsed.reusable
        ? "/share/join/" + parsed.board_id : "/patchboard-private/", request.url);
      if (parsed.reusable) inviteUrl.hash = "invite=" + encodeURIComponent(token);
      else {
        inviteUrl.searchParams.set("board", parsed.board_id);
        inviteUrl.searchParams.set("invite", token);
      }
      return json({ invite_url: inviteUrl.href, expires_at: expiry,
        role: parsed.role, reusable: parsed.reusable, invite_id: pending.value.id }, 201);
    }
    if (pathname === "/patchboard-private/api/invites" && request.method === "GET") {
      const boardId = boardIdSchema.parse(url.searchParams.get("board_id"));
      const board = await db.one(app.boards.where({ id: boardId }));
      if (!board || board.ownerId !== accountId) return json({ error: "Only owner may manage sharing" }, 403);
      const rows = await db.all(app.boardInvites.where({ boardId }).limit(200));
      // Only opaque IDs and metadata leave the server, never stored invite digests.
      return json({ invites: rows.filter((row) =>
        row.expiresAtEpochMs === null || row.expiresAtEpochMs > Date.now())
        .map((row) => ({ id: row.id, role: row.role, reusable: !row.singleUse,
          expires_at: row.expiresAtEpochMs })) });
    }
    if (pathname === "/patchboard-private/api/invites/revoke-all" && request.method === "POST") {
      const { board_id } = z.object({ board_id: boardIdSchema }).strict().parse(await safeJson(request));
      const result = await db.serializableTransaction(async (tx) => {
        const board = await tx.one(app.boards.where({ id: board_id }));
        if (!board || board.ownerId !== accountId) throw new PrivatePermissionDenied();
        const invites = await tx.all(app.boardInvites.where({ boardId: board_id }));
        for (const invite of invites) tx.delete(app.boardInvites, invite.id);
        return invites.length;
      });
      await result.wait({ timeoutMs: 10000 });
      return json({ revoked_count: result.value });
    }
    if (pathname === "/patchboard-private/api/invites/revoke" && request.method === "POST") {
      const parsed = z.object({ board_id: boardIdSchema, invite_id: boardIdSchema })
        .strict().parse(await safeJson(request));
      const write = await db.serializableTransaction(async (tx) => {
        const board = await tx.one(app.boards.where({ id: parsed.board_id }));
        if (!board || board.ownerId !== accountId) throw new PrivatePermissionDenied();
        const invite = await tx.one(app.boardInvites.where({
          id: parsed.invite_id, boardId: parsed.board_id,
        }));
        if (invite) tx.delete(app.boardInvites, invite.id);
        return Boolean(invite);
      });
      await write.wait({ timeoutMs: 10000 });
      return json({ revoked: write.value });
    }
    if (pathname === "/patchboard-private/api/members" && request.method === "GET") {
      const boardId = boardIdSchema.parse(url.searchParams.get("board_id"));
      const board = await db.one(app.boards.where({ id: boardId }));
      if (!board || board.ownerId !== accountId) return json({ error: "Only owner may manage members" }, 403);
      const rows = await db.all(app.boardMembers.where({ boardId }).limit(200));
      const members = [{ id: board.ownerId, role: "owner", role_version: null },
        ...rows.map((row) => ({ id: row.userId, role: row.role,
          role_version: row.roleVersion }))];
      // Server-side owner-only join, scoped strictly to existing Jazz grants.
      // No arbitrary user-profile lookup or email address is exposed.
      const names = memberDisplayNames(privateAuthDatabase(), members.map((member) => member.id));
      return json({ members: members.map((member) => ({
        ...member, name: names.get(member.id) ?? null,
      })) });
    }
    if (pathname === "/patchboard-private/api/members/role" && request.method === "POST") {
      const parsed = z.object({
        board_id: boardIdSchema, user_id: boardIdSchema,
        role: z.enum(["editor", "viewer"]),
        expected_version: z.number().int().positive(),
        request_id: requestSchema,
      }).strict().parse(await safeJson(request));
      // Existing route has already obtained a VERIFIED Better Auth session
      // and original server.jazz.createAccountFor(subject) Jazz actor.
      try {
        const result = await changeNativeBoardMemberRole(db, accountId, {
          boardId: parsed.board_id, memberId: parsed.user_id,
          assignedRole: parsed.role,
          expectedVersion: parsed.expected_version,
          requestId: parsed.request_id,
        });
        return json({
          user_id: result.memberId, previous_role: result.previousRole,
          assigned_role: result.assignedRole,
          role_version: result.membershipVersion,
          changed: result.changed, receipt_id: result.receiptId,
        });
      } catch (error) {
        if (error instanceof BoardRoleChangeError) {
          return json({ error: error.code },
            error.code === "FORBIDDEN" ? 403 :
            error.code === "MEMBER_NOT_FOUND" ? 404 : 409);
        }
        throw error;
      }
    }
    if (pathname === "/patchboard-private/api/members/remove" && request.method === "POST") {
      const parsed = z.object({ board_id: boardIdSchema, user_id: boardIdSchema })
        .strict().parse(await safeJson(request));
      const write = await db.serializableTransaction(async (tx) => {
        const board = await tx.one(app.boards.where({ id: parsed.board_id }));
        if (!board || board.ownerId !== accountId ||
            parsed.user_id === board.ownerId) throw new PrivatePermissionDenied();
        const member = await tx.one(app.boardMembers.where({
          boardId: parsed.board_id, userId: parsed.user_id,
        }));
        if (member) tx.delete(app.boardMembers, member.id);
        return Boolean(member);
      });
      await write.wait({ timeoutMs: 10000 });
      return json({ removed: write.value });
    }
    if (pathname === "/patchboard-private/api/join" && request.method === "POST") {
      const parsed = z.object({
        board_id: boardIdSchema, token: inviteSchema,
      }).strict().parse(await safeJson(request));
      const digest = createHash("sha256").update(parsed.token).digest("hex");
      try {
        // The server-only claim command shares one authoritative transaction
        // with the owner-role CAS contract and is exercised by its own tests.
        await claimBearerInvitation(db, parsed.board_id, digest, accountId);
        return json({ joined: true, board_id: parsed.board_id }, 200);
      } catch (error) {
        if (String(error).includes("INVITE_INVALID")) return json({ error: "Invite invalid, used or expired" }, 404);
        throw error;
      }
    }
    if (pathname === "/patchboard-private/api/board" && request.method === "GET") {
      const boardId = boardIdSchema.parse(url.searchParams.get("board_id"));
      await requirePrivateBoardAccess(db, boardId, accountId);
      const board = await Effect.runPromise(readBoard(db, boardId));
      return json(board);
    }
    if (pathname === "/patchboard-private/api/note" && request.method === "POST") {
      const parsed = z.object({
        board_id: boardIdSchema, text: textSchema, request_id: requestSchema,
      }).strict().parse(await safeJson(request));
      const created = await Effect.runPromise(createMcpNote(db, {
        boardId: parsed.board_id,
        text: parsed.text,
        requestId: parsed.request_id,
        actorId: accountId, // derived solely from Better Auth, never client input
        authorName: session.user.name,
      }));
      return json(created, 201);
    }
    if (pathname === "/patchboard-private/api/note/update" && request.method === "POST") {
      const parsed = z.object({
        note_id: boardIdSchema, text: textSchema,
      }).strict().parse(await safeJson(request));
      return json(await changePrivateNote(db, {
        noteId: parsed.note_id, actorId: accountId, fields: { text: parsed.text },
      }));
    }
    if (pathname === "/patchboard-private/api/note/move" && request.method === "POST") {
      const parsed = z.object({
        note_id: boardIdSchema, x: positionSchema, y: positionSchema,
      }).strict().parse(await safeJson(request));
      return json(await changePrivateNote(db, {
        noteId: parsed.note_id, actorId: accountId,
        fields: { x: parsed.x, y: parsed.y },
      }));
    }
    // Isolated applet runtime values live in their own Jazz rows, with
    // independent optimistic versions from the board geometry.
    if(pathname==="/patchboard-private/api/mini-app-state"){
      if(request.method==="GET"){
        return json(await getSharedMiniAppState(db,boardIdSchema.parse(url.searchParams.get("board_id")),accountId,entityIdSchema.parse(url.searchParams.get("note_id"))));
      }
      if(request.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
      if(request.headers.get("origin")!==url.origin)return json({error:"ORIGIN_MISMATCH"},403);
      const parsed=z.object({board_id:boardIdSchema,note_id:entityIdSchema,expected_version:z.number().int().nonnegative(),
        value:z.object({mini_app_value:z.unknown()}).strict()}).strict().parse(await safeJson(request,20480));
      if(!Object.hasOwn(parsed.value,"mini_app_value"))return json({error:"INVALID_MINI_APP_STATE"},400);
      return json(await saveSharedMiniAppState(db,{boardId:parsed.board_id,noteId:parsed.note_id,actorId:accountId,
        expectedVersion:parsed.expected_version,value:parsed.value.mini_app_value}));
    }
    if (pathname === "/patchboard-private/api/applet-state" && request.method === "GET") {
      const boardId = boardIdSchema.parse(url.searchParams.get("board_id"));
      const noteId = entityIdSchema.parse(url.searchParams.get("note_id"));
      return json(await getSharedAppletState(db, boardId, accountId, noteId));
    }
    if (pathname === "/patchboard-private/api/applet-state" && request.method === "POST") {
      const parsed = z.object({
        board_id: boardIdSchema, note_id: entityIdSchema,
        expected_version: z.number().int().nonnegative(),
        value: z.record(z.string(), z.unknown()),
      }).strict().parse(await safeJson(request, 20_480));
      return json(await saveSharedAppletState(db, {
        boardId: parsed.board_id, noteId: parsed.note_id,
        actorId: accountId, expectedVersion: parsed.expected_version, value: parsed.value,
      }));
    }
    // Discover the existing native catalog profile for the authenticated board.
    // These are hints, not authority: every existing route rechecks its gate/role.
    if(pathname==="/patchboard-private/api/records/assistant-capabilities" && request.method==="GET"){
      const boardId=boardIdSchema.parse(url.searchParams.get("board_id"));
      const role=await canvasBoardRole(db,boardId,accountId);
      const qa=typedRecordQaEnabled(), persistent=persistentTextCatalogEnabled();
      return json({
        tableCreate:role==="owner"&&(qa||persistent),
        rowCreate:role==="owner"&&qa,
        patchMode:role==="viewer"?"none":qa?"qa":persistentNativeRowEditingEnabled()?"primary":"none",
        sharedView:qa||persistentFilteredSharingEnabled(),
        profile:qa?"qa-typed":persistent?"persistent-text":"disabled",
      });
    }
    // Shared authoritative catalog commands; persistent opt-in only enables
    // Owner table/row creation and Owner readback; sharing is separately opted in.
    if(pathname==="/patchboard-private/api/records/tables/create" &&
      request.method==="POST"){
      if(!typedRecordQaEnabled()&&!persistentTextCatalogEnabled())return json({error:"Not found"},404);
      const parsed=z.object({
        board_id:boardIdSchema,
        request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
        name:z.string(),primary_field_name:z.string(),
        default_view_name:z.string()
      }).strict().parse(await safeJson(request));
      return json(await createTextTable(db,{
        boardId:parsed.board_id,actorId:accountId,
        requestId:parsed.request_id,name:parsed.name,
        primaryFieldName:parsed.primary_field_name,
        defaultViewName:parsed.default_view_name
      }),201);
    }
    if(pathname==="/patchboard-private/api/records/rows/create" &&
      request.method==="POST"){
      if(!typedRecordQaEnabled()&&!persistentTextCatalogEnabled())return json({error:"Not found"},404);
      const parsed=z.object({
        board_id:boardIdSchema,dataset_id:boardIdSchema,
        request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
        schema_version:z.number().int().positive(),field_id:boardIdSchema,
        value:z.string().max(2000)
      }).strict().parse(await safeJson(request));
      return json(await addTextRow(db,{
        boardId:parsed.board_id,datasetId:parsed.dataset_id,
        actorId:accountId,requestId:parsed.request_id,
        schemaVersion:parsed.schema_version,
        fieldId:parsed.field_id,value:parsed.value
      }),201);
    }
    // Explicit browser-only edit projection; existing owner and share routes
    // retain their previous permissions and the QA patch route stays disabled.
    if(pathname==="/patchboard-private/api/records/editable-views"&&request.method==="GET"){
      if(!persistentNativeRowEditingEnabled())return json({error:"Not found"},404);
      const boardId=boardIdSchema.parse(url.searchParams.get("board_id"));
      return json(await listEditorSavedTypedViews(db,{boardId,actorId:accountId}));
    }
    if(pathname==="/patchboard-private/api/records/editable-view-query"&&request.method==="POST"){
      if(!persistentNativeRowEditingEnabled())return json({error:"Not found"},404);
      const input=z.object({
        board_id:boardIdSchema,dataset_id:boardIdSchema,view_id:boardIdSchema,
        page_size:z.number().int().min(1).max(20),cursor:z.string().max(20000).optional(),
      }).strict().parse(await safeJson(request,32_000));
      return json(await querySavedTypedView(db,privateAuthDatabase(),{
        boardId:input.board_id,datasetId:input.dataset_id,viewId:input.view_id,
        editorActorId:accountId,verifiedSubjectId:session.user.id,channel:"browser",
        pageSize:input.page_size,cursor:input.cursor
      }));
    }
    if(pathname==="/patchboard-private/api/records/rows/patch"&&request.method==="POST"){
      if(!persistentNativeRowEditingEnabled())return json({error:"Not found"},404);
      const input=z.object({
        board_id:boardIdSchema,dataset_id:boardIdSchema,record_id:boardIdSchema,
        field_id:boardIdSchema,schema_version:z.number().int().positive(),
        expected_version:z.number().int().positive(),request_id:requestSchema,
        value:z.string().max(2000)
      }).strict().parse(await safeJson(request,20_480));
      return json(await patchTypedRecord(db,{
        boardId:input.board_id,datasetId:input.dataset_id,recordId:input.record_id,
        actorId:accountId,schemaVersion:input.schema_version,
        expectedVersion:input.expected_version,requestId:input.request_id,
        set:{[input.field_id]:input.value}
      },{primaryTextOnly:true}));
    }
    // Owner Data picker for the explicit catalog profiles. This GET
    // never exposes token hashes, records, credentials or member lists.
    if(pathname==="/patchboard-private/api/records/views" &&
      request.method==="GET"){
      if(!typedRecordQaEnabled()&&!persistentTextCatalogEnabled()&&!qaHttpsCatalogProfile())return json({error:"Not found"},404);
      const boardId=boardIdSchema.parse(url.searchParams.get("board_id"));
      if(!typedRecordQaEnabled()&&!persistentTextCatalogEnabled()&&!qaHttpsCatalogBoardAllowed(boardId))return json({error:"Not found"},404);
      return json(await listOwnerSavedTypedViews(db,{
        boardId,actorId:accountId
      }));
    }
    if(pathname==="/patchboard-private/api/records/views/shares" &&
      request.method==="GET"){
      if(!typedRecordQaEnabled()&&!persistentFilteredSharingEnabled())return json({error:"Not found"},404);
      const boardId=boardIdSchema.parse(url.searchParams.get("board_id"));
      const datasetId=boardIdSchema.parse(url.searchParams.get("dataset_id"));
      const viewId=boardIdSchema.parse(url.searchParams.get("view_id"));
      return json(await listOwnerTypedViewShares(db,privateAuthDatabase(),{
        boardId,datasetId,viewId,actorId:accountId
      }));
    }
    // Dim0 canvas transport: all entities are persisted in Jazz and scoped to the
    // Better Auth account, never to an arbitrary actor ID supplied by the browser.
    if (pathname === "/patchboard-private/api/canvas" && request.method === "GET") {
      const boardId = boardIdSchema.parse(url.searchParams.get("board_id"));
      const snapshot=await readGenerationSnapshot(privateAuthDatabase(),boardId,()=>readNativeCanvasSnapshot(db,boardId,accountId));
      return json({...snapshot.entities,generation:snapshot.generation});
    }
    if (pathname === "/patchboard-private/api/canvas/presence" && request.method === "POST") {
      const input = presenceInput.parse(await safeJson(request,4096));
      return json(await canvasPresence.update(db,accountId,session.user.id,session.user.name,input));
    }
    if(pathname==="/patchboard-private/api/canvas/page"&&request.method==="GET"){
      const allowed=new Set(["board_id",...Object.keys(canvasPageQuery.shape)]);
      for(const key of url.searchParams.keys()){
        if(!allowed.has(key)||url.searchParams.getAll(key).length!==1)throw new z.ZodError([]);
      }
      const rawBoardId=url.searchParams.get("board_id");
      const boardId=boardIdSchema.parse(rawBoardId);
      const values:Record<string,unknown>={board_id:boardId};
      for(const key of Object.keys(canvasPageQuery.shape)){
        const raw=url.searchParams.get(key);
        if(raw===null)continue;
        if(key==="offset"||key==="limit"){
          if(!/^[0-9]+$/.test(raw))throw new z.ZodError([]);
          values[key]=Number(raw);
        }else if((key==="parent_id"||key==="cursor")&&raw==="null")values[key]=null;
        else values[key]=raw;
      }
      const {board_id:parsedBoardId,...input}=canvasPageQuery.extend({board_id:boardIdSchema}).strict().parse(values);
      return json(await queryCanvasEntityPage(db,parsedBoardId,accountId,input));
    }
    if(pathname==="/patchboard-private/api/canvas/doc-search"&&request.method==="POST"){
      const {board_id,...input}=docSearchInput.extend({board_id:boardIdSchema}).parse(await safeJson(request,4096));
      return json(await searchCanvasDocuments(db,board_id,accountId,input));
    }
    if(pathname==="/patchboard-private/api/canvas/write-document"&&request.method==="POST"){
      const {board_id,...input}=writeDocumentInput.extend({board_id:boardIdSchema}).parse(await safeJson(request,1_300_000));
      return json(await writeCanvasDocument(db,board_id,accountId,input),input.expected_version===0?201:200);
    }
    if(pathname==="/patchboard-private/api/canvas/learn-html-widget"&&request.method==="GET"){
      return json(await learnCanvasHtmlWidget(db,boardIdSchema.parse(url.searchParams.get("board_id")),accountId));
    }
    if (pathname === "/patchboard-private/api/canvas/learn-applet" && request.method === "GET") {
      const boardId=boardIdSchema.parse(url.searchParams.get("board_id"));
      return json(await learnCanvasApplet(db,boardId,accountId));
    }
    if (pathname === "/patchboard-private/api/canvas/learn-diagram" && request.method === "GET") {
      const boardId=boardIdSchema.parse(url.searchParams.get("board_id"));
      return json(await learnCanvasDiagram(db,boardId,accountId));
    }
    if (pathname === "/patchboard-private/api/canvas/navigate" && request.method === "POST") {
      const { board_id, ...input } = navigateFolderInput.extend({ board_id: boardIdSchema }).parse(await safeJson(request, 4096));
      return json(await navigateCanvasFolder(db, board_id, accountId, input));
    }
    if (pathname === "/patchboard-private/api/canvas/search" && request.method === "POST") {
      const input = searchInput.parse(await safeJson(request, 4096));
      return json(await searchCanvasNotes(db, accountId, input));
    }
    if (pathname === "/patchboard-private/api/canvas/entity" && request.method === "GET") {
      const boardId = boardIdSchema.parse(url.searchParams.get("board_id"));
      const entityId = entityIdSchema.parse(url.searchParams.get("entity_id"));
      return json(await getCanvasEntity(db, boardId, accountId, entityId));
    }
    // Server-only saved projection. Persistent browser sharing has its own
    // opt-in and exact action allowlist; it never grants membership or
    // expands the OAuth/MCP inventory. Owner preview is also available in
    // the narrower text catalog and external read-only QA profile.
    if(pathname.startsWith("/patchboard-private/api/records/views/") &&
      request.method==="POST"){
      const ownerPreview=pathname==="/patchboard-private/api/records/views/owner-query"&&
        (persistentTextCatalogEnabled()||qaHttpsCatalogProfile());
      const persistentShareAction=persistentFilteredSharingEnabled()&&[
        "/patchboard-private/api/records/views/create",
        "/patchboard-private/api/records/views/share",
        "/patchboard-private/api/records/views/revoke",
        "/patchboard-private/api/records/views/query"
      ].includes(pathname);
      if(!typedRecordQaEnabled()&&!ownerPreview&&!persistentShareAction)return json({error:"Not found"},404);
      const definition=z.object({
        name:z.string().trim().min(1).max(80),
        allowed_field_ids:z.array(boardIdSchema).min(1).max(20),
        filter:z.object({
          op:z.literal("text_prefix"),field_id:boardIdSchema,
          value:z.string().max(80)
        }).strict(),
        sort:z.object({
          field_id:boardIdSchema,direction:z.enum(["asc","desc"])
        }).strict(),
      }).strict();
      const viewRef={
        board_id:boardIdSchema,dataset_id:boardIdSchema,view_id:boardIdSchema
      };
      const toDefinition=(value:z.infer<typeof definition>)=>({
        name:value.name,allowedFieldIds:value.allowed_field_ids,
        filter:{op:value.filter.op,fieldId:value.filter.field_id,
          value:value.filter.value},
        sort:{fieldId:value.sort.field_id,
          direction:value.sort.direction}
      });
      if(pathname.endsWith("/owner-query")){
        const input=z.object({...viewRef,
          page_size:z.number().int().min(1).max(20),
          cursor:z.string().max(20000).optional(),
        }).strict().parse(await safeJson(request,32_000));
        if(!typedRecordQaEnabled()&&!persistentTextCatalogEnabled()&&!qaHttpsCatalogBoardAllowed(input.board_id))return json({error:"Not found"},404);
        return json(await querySavedTypedView(db,privateAuthDatabase(),{
          boardId:input.board_id,datasetId:input.dataset_id,
          viewId:input.view_id,ownerActorId:accountId,
          verifiedSubjectId:session.user.id,channel:"browser",
          pageSize:input.page_size,cursor:input.cursor
        }));
      }
      if(pathname.endsWith("/create")){
        const input=z.object({
          board_id:boardIdSchema,dataset_id:boardIdSchema,
          definition
        }).strict().parse(await safeJson(request));
        return json(await createSavedTypedView(db,{
          boardId:input.board_id,datasetId:input.dataset_id,
          actorId:accountId,definition:toDefinition(input.definition)
        }),201);
      }
      if(pathname.endsWith("/revise")){
        const input=z.object({...viewRef,
          expected_version:z.number().int().positive(),definition
        }).strict().parse(await safeJson(request));
        return json(await changeSavedTypedView(db,{
          boardId:input.board_id,datasetId:input.dataset_id,
          viewId:input.view_id,expectedVersion:input.expected_version,
          actorId:accountId,definition:toDefinition(input.definition)
        }));
      }
      if(pathname.endsWith("/share")){
        const input=z.object(viewRef).strict().parse(await safeJson(request));
        return json(await issueTypedViewShare(db,privateAuthDatabase(),{
          boardId:input.board_id,datasetId:input.dataset_id,
          viewId:input.view_id,actorId:accountId,
          verifiedSubjectId:session.user.id
        }),201);
      }
      if(pathname.endsWith("/revoke")){
        const input=z.object({...viewRef,
          share_id:boardIdSchema,
          expected_version:z.number().int().positive()
        }).strict().parse(await safeJson(request));
        return json(await revokeTypedViewShare(db,privateAuthDatabase(),{
          boardId:input.board_id,datasetId:input.dataset_id,
          viewId:input.view_id,actorId:accountId,
          shareId:input.share_id,expectedVersion:input.expected_version
        }));
      }
      if(pathname.endsWith("/query")){
        const input=z.object({...viewRef,
          share_token:z.string().min(1).max(80),
          page_size:z.number().int().min(1).max(20),
          cursor:z.string().max(20000).optional(),
          record_id:boardIdSchema.optional(),
          requested_field_ids:z.array(boardIdSchema).min(1).max(20).optional(),
          requested_sort_field_id:boardIdSchema.optional(),
          requested_filter_field_id:boardIdSchema.optional(),
        }).strict().parse(await safeJson(request,32_000));
        return json(await querySavedTypedView(db,privateAuthDatabase(),{
          boardId:input.board_id,datasetId:input.dataset_id,
          viewId:input.view_id,shareToken:input.share_token,
          verifiedSubjectId:session.user.id,channel:"browser",
          pageSize:input.page_size,cursor:input.cursor,recordId:input.record_id,
          requestedFieldIds:input.requested_field_ids,
          requestedSortFieldId:input.requested_sort_field_id,
          requestedFilterFieldId:input.requested_filter_field_id
        }));
      }
    }
    if(pathname==="/patchboard-private/api/records/dataset"&&
      request.method==="GET"){
      if(!typedRecordQaEnabled())return json({error:"Not found"},404);
      const boardId=boardIdSchema.parse(url.searchParams.get("board_id"));
      const datasetId=boardIdSchema.parse(url.searchParams.get("dataset_id"));
      const board=await db.one(app.boards.where({id:boardId}));
      if(!board||board.ownerId!==accountId)
        throw new TypedViewAccessDenied();
      const dataset=await db.one(app.typedDatasets.where({id:datasetId}));
      if(!dataset||dataset.boardId!==boardId)
        throw new TypedViewAccessDenied();
      const records=await db.all(app.typedRecords.where({datasetId}).limit(501));
      if(records.length>500||records.some(r=>r.boardId!==boardId))
        throw new TypedViewUnsupported("VIEW_DATASET_LIMIT_500");
      const fields=await db.all(app.typedFields.where({datasetId}).limit(101));
      if(fields.length>100||fields.some(f=>f.boardId!==boardId))
        throw new TypedViewUnsupported("VIEW_INVALID_DEFINITION");
      return json({boardId,datasetId,
        fields:fields.map(f=>({id:f.id,name:f.name,kind:f.kind})),
        records:records.map(r=>({id:r.id,version:r.version,cells:r.cells}))});
    }
    if(pathname==="/patchboard-private/api/records/record" &&
      request.method==="GET"){
      if(!typedRecordQaEnabled())return json({error:"Not found"},404);
      const boardId=boardIdSchema.parse(url.searchParams.get("board_id"));
      const datasetId=boardIdSchema.parse(url.searchParams.get("dataset_id"));
      const recordId=boardIdSchema.parse(url.searchParams.get("record_id"));
      return json(await readTypedRecord(db,{
        boardId,datasetId,recordId,actorId:accountId
      }));
    }
    if(pathname==="/patchboard-private/api/records/patch" &&
      request.method==="POST"){
      if(!typedRecordQaEnabled())return json({error:"Not found"},404);
      const parsed=z.object({
        board_id:boardIdSchema,dataset_id:boardIdSchema,record_id:boardIdSchema,
        schema_version:z.number().int().positive(),
        expected_version:z.number().int().positive(),
        request_id:requestSchema,
        set:z.record(boardIdSchema,z.union([
          z.string().max(2000),z.number().finite(),z.boolean(),z.null()
        ]))
      }).strict().parse(await safeJson(request,20_480));
      return json(await patchTypedRecord(db,{
        boardId:parsed.board_id,datasetId:parsed.dataset_id,
        recordId:parsed.record_id,actorId:accountId,
        schemaVersion:parsed.schema_version,
        expectedVersion:parsed.expected_version,
        requestId:parsed.request_id,set:parsed.set
      }));
    }
    if (pathname === "/patchboard-private/api/canvas/move" && request.method === "POST") {
      const { board_id, ...input } = moveCanvasInput.extend({ board_id: boardIdSchema }).parse(await safeJson(request, 32_768));
      try {
        return json(await moveCanvasEntities(db, board_id, accountId, input));
      } catch (error) {
        if (error instanceof CanvasConflict) return json({ error: "VERSION_CONFLICT" }, 409);
        throw error;
      }
    }
    if(pathname==="/patchboard-private/api/canvas/board-context"&&request.method==="GET"){
      return json(await readNativeBoardContext(db,boardIdSchema.parse(url.searchParams.get("board_id")),accountId));
    }
    if(pathname==="/patchboard-private/api/canvas/format"&&request.method==="POST"){
      const {board_id,...input}=formatCanvasInput.extend({board_id:boardIdSchema}).parse(await safeJson(request,250000));
      return json(await formatCanvasEntity(db,board_id,accountId,input));
    }
    if (pathname === "/patchboard-private/api/canvas/resolve-answer-diagram" && request.method === "POST") {
      const {board_id,...input}=answerDiagramTransportInput.extend({board_id:boardIdSchema}).parse(await safeJson(request,100_000));
      return json(await resolveAnswerDiagram(db,board_id,accountId,input));
    }
    if (pathname === "/patchboard-private/api/canvas/create-answer-diagram" && request.method === "POST") {
      const {board_id,...input}=answerDiagramTransportInput.extend({board_id:boardIdSchema}).parse(await safeJson(request,100_000));
      return json(await createAnswerDiagram(db,board_id,accountId,input));
    }
    if (pathname === "/patchboard-private/api/canvas/arrange" && request.method === "POST") {
      const { board_id, ...input } = arrangeNotesInput.extend({ board_id: boardIdSchema }).parse(await safeJson(request, 32768));
      return json(await arrangeCanvasNotes(db, board_id, accountId, input));
    }
    if (pathname === "/patchboard-private/api/canvas/group" && request.method === "POST") {
      const { board_id, ...input } = groupCanvasInput.extend({ board_id: boardIdSchema }).parse(await safeJson(request, 32768));
      return json(await groupCanvasEntities(db, board_id, accountId, input));
    }
    if(pathname==="/patchboard-private/api/canvas/create-artifact"&&request.method==="POST"){
      const {board_id,...input}=writeArtifactInput.extend({board_id:boardIdSchema}).parse(await safeJson(request,250000));
      return json(await createCanvasArtifact(db,board_id,accountId,input),201);
    }
    if (pathname === "/patchboard-private/api/canvas/create-link" && request.method === "POST") {
      const { board_id, ...input } = createLinkInput.extend({ board_id: boardIdSchema }).parse(await safeJson(request, 16384));
      return json(await createCanvasLink(db, board_id, accountId, input), 201);
    }
    if (pathname === "/patchboard-private/api/canvas/create-folder" && request.method === "POST") {
      const { board_id, ...input } = createFolderInput.extend({ board_id: boardIdSchema }).parse(await safeJson(request, 16_384));
      return json(await createCanvasFolder(db, board_id, accountId, input), 201);
    }
    if(pathname==="/patchboard-private/api/canvas/create-code-sandbox"&&request.method==="POST"){
      const {board_id,...input}=createCodeSandboxInput.extend({board_id:boardIdSchema}).parse(await safeJson(request,128_000));
      return json(await createCodeSandbox(db,board_id,accountId,input));
    }
    if (pathname === "/patchboard-private/api/canvas/create-sheet-child" && request.method === "POST") {
      const {board_id,...input}=createSheetChildInput.extend({board_id:boardIdSchema}).parse(await safeJson(request,128_000));
      return json(await createSheetChild(db,board_id,accountId,input));
    }
    if (pathname === "/patchboard-private/api/canvas/write-note" && request.method === "POST") {
      const { board_id, ...input } = writeNoteInput.extend({ board_id: boardIdSchema }).parse(await safeJson(request, 128_000));
      return json(await createTypedCanvasNote(db, board_id, accountId, input), 201);
    }
    if (pathname === "/patchboard-private/api/canvas/create" && request.method === "POST") {
      const parsed = z.object({
        board_id: boardIdSchema, kind: z.enum(["node", "link"]),
        payload: canvasPayloadSchema,
      }).strict().parse(await safeJson(request, 131_072));
      return json(await createCanvasEntity(db, {
        boardId: parsed.board_id, actorId: accountId, kind: parsed.kind, payload: parsed.payload,
      }), 201);
    }
    if(pathname==="/patchboard-private/api/canvas/community-schedule-event"){
      if(process.env.DIM0_COMMUNITY_SCHEDULE_SUPPLEMENT!=="1")return json({error:"Not found"},404);
      if(request.method!=="POST")return Response.json({error:"METHOD_NOT_ALLOWED"},{status:405,headers:{...noStore,allow:"POST"}});
      if(request.headers.get("origin")!==url.origin||expectedAccount!==accountId)return json({error:"ACCOUNT_OR_ORIGIN_CHANGED"},403);
      if(url.search)return json({error:"Invalid input"},400);
      if(request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()!=="application/json")
        return json({error:"UNSUPPORTED_MEDIA_TYPE"},415);
      let body:unknown;
      try{body=await safeJson(request,100_000)}catch(error){
        return error instanceof Error&&error.message==="Request too large"?
          json({error:"PAYLOAD_TOO_LARGE"},413):json({error:"Invalid input"},400);
      }
      const input=parseScheduleSupplementCommand(body,accountId);
      if(lease)bindNativeScheduleSupplementLease(privateAuthDatabase(),lease,input);
      return json(await patchCommunityScheduleEvent(db,input));
    }
    if (pathname === "/patchboard-private/api/canvas/patch" && request.method === "POST") {
      const parsed=z.object({
        board_id:boardIdSchema,entity_id:entityIdSchema,
        expected_version:z.number().int().positive(),request_id:requestSchema,
        field_patch:canvasFieldPatchSchema,sheet_ancestry:sheetPatchAncestrySchema.optional()
      }).strict().parse(await safeJson(request, 128_000));
      const input={boardId:parsed.board_id,actorId:accountId,id:parsed.entity_id,
        expectedVersion:parsed.expected_version,requestId:parsed.request_id,patch:parsed.field_patch,sheetAncestry:parsed.sheet_ancestry};
      if(lease)bindNativePatchLease(privateAuthDatabase(),lease,input);
      return json(await patchCanvasMarkdown(db,input));
    }
    if (pathname === "/patchboard-private/api/canvas/update" && request.method === "POST") {
      const parsed = z.object({
        board_id: boardIdSchema, entity_id: entityIdSchema,
        expected_version: z.number().int().positive(),
        payload: canvasPayloadSchema,
      }).strict().parse(await safeJson(request, 131_072));
      return json(await updateCanvasEntity(db, {
        boardId: parsed.board_id, actorId: accountId, id: parsed.entity_id,
        expectedVersion: parsed.expected_version, payload: parsed.payload,
      }));
    }
    if (pathname === "/patchboard-private/api/canvas/restore-latest" && request.method === "POST") {
      const parsed=z.object({board_id:boardIdSchema,entity_id:entityIdSchema,
        expected_version:z.number().int().positive(),request_id:requestSchema
      }).strict().parse(await safeJson(request));
      return json(await restoreLatestNoteRevision(db,{boardId:parsed.board_id,actorId:accountId,
        id:parsed.entity_id,expectedVersion:parsed.expected_version,requestId:parsed.request_id}));
    }
    if (pathname === "/patchboard-private/api/canvas/delete" && request.method === "POST") {
      const parsed = z.object({
        board_id: boardIdSchema, entity_id: entityIdSchema,
        expected_version: z.number().int().positive(), incident_link:linkedDeletionTarget.optional(),incident_links:linkedDeletionTargets.optional(),
      }).strict().parse(await safeJson(request));
      return json(await deleteCanvasEntity(db, {
        boardId: parsed.board_id, actorId: accountId, id: parsed.entity_id,
        expectedVersion: parsed.expected_version,...(parsed.incident_link?{incidentLink:parsed.incident_link}:{}),...(parsed.incident_links?{incidentLinks:parsed.incident_links}:{}),
      }, pageLifetimes));
    }
    if (pathname === "/patchboard-private/api/canvas/delete-sheet-subtree" && request.method === "POST") {
      const parsed = z.object({ board_id: boardIdSchema, ...deleteSheetSubtreeInput.shape }).strict()
        .parse(await safeJson(request, 32_768));
      return json(await deleteSheetSubtree(db, parsed.board_id, accountId, {
        root_id: parsed.root_id, entities: parsed.entities, request_id: parsed.request_id,
      }, pageLifetimes ? { pageLifetimes } : undefined));
    }
    return json({ error: "Not found" }, 404);
  } catch (error) {
    if(error instanceof JazzBoardQuotaReached||error instanceof JazzNodeQuotaReached)return json({error:error.message},402);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return json({ error: "Invalid input" }, 400);
    if (error instanceof PrivatePermissionDenied) return json({ error: "Not authorized" }, 403);
    if (error instanceof DemoBoardMissing) return json({ error: "Board unavailable" }, 404);
    if (error instanceof RequestIdConflict) return json({ error: "Request ID conflict" }, 409);
    if (error instanceof CanvasPermissionDenied) return json({ error: "Canvas access denied" }, 403);
    if (error instanceof CanvasHierarchyConflict) return json({ error: error.code }, 409);
    if (error instanceof CanvasConflict) return json({ error: "Canvas version conflict" }, 409);
    if(error instanceof TopicSubscriptionConflict)return json({error:error.code,...(error.code==="COMMIT_OUTCOME_UNKNOWN"?{retry_same_request_only:true}:{})},error.code==="COMMIT_OUTCOME_UNKNOWN"?503:error.code==="TOPIC_NOT_FOUND"?404:409);
    if(error instanceof AssistantMemoryConflict)return json({error:error.code,...(error.code==="COMMIT_OUTCOME_UNKNOWN"?{retry_same_request_only:true}:{})},error.code==="COMMIT_OUTCOME_UNKNOWN"?503:409);
    if(error instanceof AssistantThreadInvalid)return json({error:error.code},error.code==="THREAD_NOT_FOUND"?404:400);
    if(error instanceof AssistantThreadConflict)return json({error:error.code,...(error.code==="COMMIT_OUTCOME_UNKNOWN"?{retry_same_request_only:true}:{})},error.code==="COMMIT_OUTCOME_UNKNOWN"?503:409);
    if (error instanceof CanvasRevisionNotFound) return json({error:"NOTE_REVISION_NOT_FOUND"},404);
    if (error instanceof CanvasDiagramCanceled) return json({error:"DIAGRAM_REQUEST_CANCELED"},409);
    if (error instanceof CanvasPatchRequestConflict) return json({error:"Request ID conflict"},409);
    if (error instanceof CanvasPatchCommitUnknown) return json({error:"Commit outcome unknown",request_id:error.requestId,retry_same_request_only:true},503);
    if (error instanceof CanvasMiniAppInvalid) return json({error:"MINI_APP_SOURCE_INVALID",detail:error.message},400);
    if (error instanceof CanvasAppletInvalid) return json({error:"APPLET_SOURCE_INVALID",detail:error.message},400);
    if (error instanceof CanvasWidgetInvalid) return json({error:"WIDGET_SOURCE_INVALID",detail:error.message},400);
    if (error instanceof CanvasInvalid) return json({ error: "Invalid canvas payload" }, 400);
    if(error instanceof TypedCatalogInvalid)return json({error:error.message},400);
    if(error instanceof TypedCatalogConflict)return json({error:error.message},409);
    if(error instanceof TypedCatalogLimit)return json({error:error.message},409);
    if(error instanceof TypedCatalogCommitUnknown)
      return json({error:error.message,request_id:error.requestId,
        retry_same_request_only:true},503);
    if(error instanceof TypedViewAccessDenied)return json({error:error.message},403);
    if(error instanceof TypedViewNotFound)return json({error:error.message},404);
    if(error instanceof TypedViewCursorChanged ||
      error instanceof TypedViewVersionConflict)
      return json({error:error.message},409);
    if(error instanceof TypedViewUnsupported)return json({error:error.message},400);
    if(error instanceof TypedRecordPermissionDenied)return json({error:"TYPED_RECORD_ACCESS_DENIED"},403);
    if(error instanceof TypedRecordGuardDenied)return json({error:"SERVICE_GUARD_DENIED"},403);
    if(error instanceof TypedRecordFieldInvalid)return json({error:"INVALID_FIELD"},400);
    if(error instanceof TypedRecordSchemaConflict)return json({error:"SCHEMA_VERSION_CONFLICT"},409);
    if(error instanceof TypedRecordVersionConflict)return json({error:"VERSION_CONFLICT"},409);
    if(error instanceof TypedRecordRequestConflict)return json({error:"REQUEST_ID_CONFLICT"},409);
    if(error instanceof TypedRecordCommitUnknown)return json({error:"COMMIT_OUTCOME_UNKNOWN",
      request_id:error.requestId,retry_same_request_only:true},503);
    // Intentionally do not expose internal Jazz or Better Auth errors over HTTP.
    return json({ error: "Private operation failed" }, 503);
  }
}
