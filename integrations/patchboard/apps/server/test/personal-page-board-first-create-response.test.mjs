import assert from "node:assert/strict";
import test from "node:test";
import { boardPageFirstCreateResponse } from "../src/community-view/personal-page-board-first-create-response.ts";

async function expectResponse(result, status, body) {
  const response = boardPageFirstCreateResponse(result);
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.deepEqual(await response.json(), body);
}

test("Board first-create reports only the committed Page and lifetime", async () => {
  const pageId = "32fb58961e0b48ae9a947a5230a8e404";
  const lifetimeId = "4049eaa8-d55f-4283-9c50-32aad4bdf870";
  await expectResponse({kind: "committed", pageId, lifetimeId}, 201, {pageId, lifetimeId});
});

test("unknown first-create remains 503 and makes no rollback or replay claim", async () => {
  await expectResponse({kind: "outcome_unknown", readBeforeRetry: true}, 503,
    {error: "COMMIT_OUTCOME_UNKNOWN", read_before_retry: true});
});

test("definite rejection preserves invalid, conflict and opaque unavailable", async () => {
  await expectResponse({kind: "invalid"}, 400, {error: "INVALID_PAGE_CONFIGURATION"});
  await expectResponse({kind: "conflict"}, 409, {error: "PAGE_CREATE_CONFLICT"});
  await expectResponse({kind: "unavailable"}, 404, {error: "PAGE_UNAVAILABLE"});
});
