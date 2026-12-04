export type DocumentBillingPlan="free"|"basic"|"plus";
/** Original Dim0 NODE_LIMITS.document, per board and initiating account. */
const limits:Record<DocumentBillingPlan,number>={free:3,basic:10,plus:25};
export const jazzDocumentLimit=(plan:DocumentBillingPlan,enabled:boolean):number|null=>enabled?limits[plan]:null;
