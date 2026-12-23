import assert from "node:assert/strict";
import test from "node:test";
import { CallToolRequestSchema, CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import {
  PERSONAL_PAGE_SAVE_TOOL,
  personalPageSaveMcpInput,
} from "../src/community-view/personal-page-mcp-save.ts";
import { decide, defaults, fingerprintInput, parseCommand } from "../src/page-private-contract.ts";

const membershipEpoch = "00000000-0000-4000-8000-000000000001";
const scope = { accountId: "fixture-viewer", boardId: "fixture-board", pageId: "fixture-page" };
const before = { membershipEpoch, version: 3, rules: defaults };
for (const [label, requestId, rules, changed, version] of [
  ["changed", "render-first", { hideOptionalDescription: true, meetingPlace: "first" }, true, 4],
  ["unchanged", "keep-default", defaults, false, 3],
]) {
  test(`Page Save SDK request and domain receipt round-trip (${label})`, () => {
    const envelope = CallToolRequestSchema.parse(JSON.parse(JSON.stringify({
      method: "tools/call",
      params: { name: "save_personal_page", arguments: { membershipEpoch, expectedVersion: 3, requestId, rules } },
    })));
    assert.equal(envelope.params.name, PERSONAL_PAGE_SAVE_TOOL);
    const sdkCommand = personalPageSaveMcpInput.parse(envelope.params.arguments);
    const command = parseCommand(sdkCommand);
    const { receipt } = decide(before, command, scope, fingerprintInput(command));
    const expected = { kind: "committed", receipt: { membershipEpoch, requestId, version, changed } };
    const accepted = CallToolResultSchema.parse(JSON.parse(JSON.stringify({
      content: [{ type: "text", text: JSON.stringify({ kind: "committed", receipt }) }],
    })));
    assert.equal(accepted.isError, undefined);
    assert.deepEqual(accepted.content.map(({ type }) => type), ["text"]);
    assert.deepEqual(JSON.parse(accepted.content[0].text), expected);
  });
}
