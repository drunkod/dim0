import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const verifier = fileURLToPath(new URL("./verify-dim0-qa-archive.mjs", import.meta.url));

test("the selected copy must match its original QA identity, digest and OAuth destination", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "dim0-qa-selection-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "renamed copy.zip");
  const name = "dim0-jazz-qa-0112233445566778";
  const endpoint = "https://qa.example.invalid/patchboard-private-mcp";
  const server = {
    type: "streamable-http", url: endpoint,
    extensions: { "com.openai": { auth: { type: "oauth", client: { mode: "dcr" } } } },
  };
  await writeFile(join(dir, "plugin.json"), JSON.stringify({ name }));
  await writeFile(join(dir, "mcp.json"), JSON.stringify({ mcpServers: { dim0: server } }));
  execFileSync("zip", ["-q", file, "plugin.json", "mcp.json"], { cwd: dir });
  const original = await readFile(file);
  const digest = createHash("sha256").update(original).digest("hex");
  const check = (...args) => spawnSync(process.execPath, [verifier, file, ...args], { encoding: "utf8" });
  const good = check(name, digest, endpoint);
  assert.equal(good.status, 0, good.stderr);
  assert.equal(good.stdout.trim(), "DIM0_QA_ARCHIVE_VERIFIED " + name + " " + digest);
  for (const result of [
    check("dim0-jazz", digest, endpoint),
    check("dim0-jazz-qa-aaaaaaaaaaaaaaaa", digest, endpoint),
    check(name, digest, endpoint.replace("qa.", "other.")),
    check(name, digest, endpoint + "?token=private-sentinel"),
  ]) {
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /private-sentinel/);
  }
  assert.deepEqual(await readFile(file), original);
  await writeFile(file, Buffer.concat([original, Buffer.from("changed")]));
  const changed = check(name, digest, endpoint);
  assert.equal(changed.status, 1);
  assert.match(changed.stderr, /SHA-256 mismatch/);
});
