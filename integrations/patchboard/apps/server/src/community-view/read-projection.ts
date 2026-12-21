/** Pure prototype. Call only with values derived by the authenticated server.
 * Never deserialize a request into TrustedDecision or treat it as an ACL check. */
type Field = "title" | "text";
type Scope = Readonly<{ accountId: string; boardId: string; layerId: string | null; viewId: string }>;
type Rule = Readonly<{ id: string; fields: readonly Field[] }>;
export type TrustedDecision = Readonly<{ scope: Scope; allowed: readonly Rule[] }>;
type Snapshot = Readonly<{
  scope: Scope;
  revision: number;
  records: readonly Readonly<{ id: string; boardId: string; kind: string; deleted?: boolean; payload: unknown }>[];
}>;
export type ParticipantDto = Readonly<{
  viewId: string;
  revision: number;
  rows: readonly Readonly<{ id: string; fields: readonly Readonly<{ name: Field; value: string }>[] }>[];
}>;

const object = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const markdown = (v: unknown) => {
  const value = object(v)?.markdown;
  return typeof value === "string" ? value : "";
};
const id = (v: unknown): v is string => typeof v === "string" && v.length <= 160 && v.trim().length > 0;
const valid = (s: Scope) => Boolean(s && id(s.accountId) && id(s.boardId) && id(s.viewId) &&
  (s.layerId === null || id(s.layerId)));

/** null means denied/invalid; a valid empty projection has rows: []. */
export function projectParticipantView(
  decision: TrustedDecision | null,
  snapshot: Snapshot,
  configured: readonly Rule[],
): ParticipantDto | null {
  const a = decision?.scope;
  const b = snapshot.scope;
  if (!decision || !a || !valid(a) || !valid(b) ||
      a.accountId !== b.accountId || a.boardId !== b.boardId || a.layerId !== b.layerId || a.viewId !== b.viewId ||
      !Number.isSafeInteger(snapshot.revision) || snapshot.revision < 1) return null;

  const validateRules = (rules: readonly Rule[]) => {
    const byId = new Map<string, Set<Field>>();
    if (!Array.isArray(rules)) return null;
    for (const rule of rules) {
      if (!rule || !Array.isArray(rule.fields) || !id(rule.id) || byId.has(rule.id) || rule.fields.some((name: unknown) => name !== "title" && name !== "text")) return null;
      byId.set(rule.id, new Set(rule.fields));
    }
    return byId;
  };
  const allowed = validateRules(decision.allowed);
  if (!allowed || !validateRules(configured)) return null;

  const eligible = new Map<string, Record<string, unknown>>();
  for (const record of snapshot.records) {
    if (record.deleted === true || !allowed.has(record.id)) continue;
    const p = object(record.payload);
    const kind = object(p?.style)?.type;
    if (!p || record.boardId !== a.boardId || p.graphUid !== a.boardId || p.id !== record.id ||
        (p.parentId ?? null) !== a.layerId || Object.hasOwn(p, "sheetParentId") ||
        record.kind !== "node" || p.type !== "note" || (kind !== "text" && kind !== "rectangle") ||
        markdown(p.label).trim() === "DIM0 Community Page") continue;
    if (eligible.has(record.id)) return null;
    eligible.set(record.id, p);
  }

  return { viewId: a.viewId, revision: snapshot.revision, rows: configured.flatMap(rule => {
    const p = eligible.get(rule.id), grant = allowed.get(rule.id);
    if (!p || !grant) return [];
    const fields = [...new Set(rule.fields)].filter(name => grant.has(name)).map(name => ({
      name, value: name === "title" ? markdown(p.label).slice(0, 240) : markdown(p.content).slice(0, 2000),
    }));
    return fields.length ? [{ id: rule.id, fields }] : [];
  }) };
}
