import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const demo = readFileSync(new URL("../src/mcp.ts", import.meta.url), "utf8");
const board = readFileSync(new URL("../src/private-mcp.ts", import.meta.url), "utf8");

// The ordinary non-Page MCP surface at 4c96a49e. This only inspects the
// checked-in declarations: no callback, listener, provider or Board is started.
const textInput = "z.string().trim().min(1).max(2000)";
const requestIdInput = "z.string().trim().min(1).max(128)";
const titleInput = "z.string().trim().min(1).max(80)";
const note = "text:" + textInput + ",request_id:" + requestIdInput;
const readOnly = "{readOnlyHint:true}";
const nonDestructive = "{readOnlyHint:false,destructiveHint:false}";

const canonical = text => text.replace(/\/\/[^\r\n]*/g, "").replace(/\s+/g, "").replace(/,([}])/g, "$1");
const object = text => "z.object({" + text + "}).strict()";
const escapeRE = text => text.replace(/[.*+?^\x24{}()|[\]\\]/g, "\\$&");

function registered(source, name, server) {
  const match = new RegExp(
    escapeRE(server) + '\\.registerTool\\(\\s*"' + escapeRE(name) +
      '"\\s*,\\s*\\{\\s*description\\s*:\\s*"([^"]+)"\\s*,\\s*' +
      'annotations\\s*:\\s*(\\{[^}]*\\})\\s*,\\s*' +
      'inputSchema\\s*:\\s*([\\s\\S]*?)\\s*,\\s*\\}\\s*,\\s*async\\b', "g",
  );
  const matches = [...source.replace(/^\s*\/\/[^\r\n]*/gm, "").matchAll(match)];
  assert.equal(matches.length, 1, "static ordinary registration: " + name);
  return { description: matches[0][1], annotations: canonical(matches[0][2]),
    input: canonical(matches[0][3]) };
}

const ports = [
  ["demo", demo, "server", "read_board", readOnly, "{}"],
  ["demo", demo, "server", "create_note", nonDestructive, object(note)],
  ["private", board, "mcpServer", "list_boards", readOnly, "{}"],
  ["private", board, "mcpServer", "read_board", readOnly, object("board_id:boardId")],
  ["private", board, "mcpServer", "get_board_title", readOnly, object("board_id:boardId")],
  ["private", board, "mcpServer", "create_note", nonDestructive, object("board_id:boardId," + note)],
  ["private", board, "mcpServer", "rename_board_title", nonDestructive, object(
    "board_id:boardId,title:" + titleInput +
    ",expected_version:z.number().int().min(1).max(Number.MAX_SAFE_INTEGER-1)" +
    ",request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)",
  )],
];

for (const [profile, source, server, name, annotations, input] of ports) {
  test(profile + " ordinary " + name + " retains catalog metadata and input schema", () => {
    const found = registered(source, name, server);
    assert.ok(found.description.trim().length > 0);
    assert.equal(found.annotations, annotations);
    assert.equal(found.input, input);
    if (input.includes("boardId")) assert.match(source, /\bconst\s+boardId\s*=\s*z\.string\(\)\.uuid\(\)/);
  });
}

test("ordinary Board scope and complete 12/34 tool catalogue match the accepted golden", () => {
  const source = path => readFileSync(new URL(path, import.meta.url), "utf8");
  const golden = JSON.parse(source("../../../../../docs/qa/community-20261223/legacy-mcp-baseline-c66ec47.json"));
  const canvas = source("../src/private-mcp-canvas-writes.ts");
  const analyzer = source("../src/private-mcp-portable-analyzer.ts");
  const auth = source("../src/private-auth/auth.ts");
  const names = text => [...text.matchAll(/\b(?:mcpServer|mcp)\.registerTool\(\s*"([^"]+)"/g)].map(m => m[1]);
  const sorted = xs => [...xs].sort();
  const checks = golden.checks;
  const baseline = (check, scope) => {
    const matches = checks.filter(x => x.check === check && x.scope === scope);
    assert.equal(matches.length, 1);
    return matches[0].names;
  };

  // The gates are part of the production registration path, not a second registry.
  assert.match(board, /const canRead = \(\) => grantedScopes\.has\("board:read"\)/);
  assert.match(board, /const canWrite = \(\) => grantedScopes\.has\("board:write"\)/);
  const guarded = kind => [...board.matchAll(new RegExp(
    `if\\s*\\(\\s*can${kind}\\(\\)\\s*\\)\\s*mcpServer\\.registerTool\\(\\s*"([^"]+)"`, "g"))].map(m => m[1]);
  const read = guarded("Read");
  const write = guarded("Write");
  for (const [fn, tool] of [["registerPrivateCreateCanvasEntity", "create_canvas_entity"],
    ["registerPrivateUpdateCanvasEntity", "update_canvas_entity"]]) {
    assert.match(board, new RegExp(`if\\s*\\(\\s*canWrite\\(\\)\\s*\\)\\s*${fn}\\(mcpServer,`));
    const body = canvas.split(`export function ${fn}(`)[1];
    assert.ok(body, fn);
    assert.deepEqual(names(body.split("export function ")[0]), [tool]);
    write.push(tool);
  }
  // Any new registration must be explicitly classified instead of silently ignored.
  assert.deepEqual(sorted(names(board)), sorted([...read, ...write.filter(x => !x.endsWith("canvas_entity") || !["create_canvas_entity", "update_canvas_entity"].includes(x)),
    "read_typed_view", "call-api-write", "add_text_row", "patch_typed_record"]));
  assert.deepEqual(sorted(names(canvas)), ["create_canvas_entity", "update_canvas_entity"]);
  assert.deepEqual(sorted(names(analyzer)), ["get_portable_analyzer_run", "read_portable_analyzer_report_chunk"]);
  assert.match(analyzer, /if\(!configured\|\|configured!==context\.boardId\|\|!context\.canRead\(\)\)return/);
  assert.match(board, /registerPrivateAnalyzerRead\(mcpServer,db,\{boardId:grant\.boardId,actorId,canRead,/);

  assert.equal(read.length, 12);
  assert.equal(read.length + write.length, 34);
  assert.deepEqual(sorted(read), sorted(baseline("viewer tools/list", "board:read")));
  for (const role of ["viewer", "editor"]) {
    assert.deepEqual(sorted([...read, ...write]), sorted(baseline(role + " tools/list", "board:read board:write")));
  }
  const discovery = checks.find(x => x.check === "ordinary OAuth resource discovery and supported scopes");
  assert.deepEqual(discovery.scopes, ["board:read", "board:write", "offline_access"]);
  assert.match(board, /const scopes = \["board:read", "board:write"\] as const/);
  assert.match(auth, /scopes:\s*\["board:read",\s*"board:write",\s*"offline_access",\s*\.\.\.\(\(typedRecordQaEnabled\(\)\|\|httpsCatalog\|\|persistentMcpCatalog\) \? \["table:create"\] : \[\]\)\]/);
  assert.match(auth, /clientRegistrationDefaultScopes:\s*\["board:read",\s*"board:write"\]/);
  assert.match(auth, /clientRegistrationAllowedScopes:\s*\["offline_access",/);
});
